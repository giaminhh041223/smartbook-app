import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { withTransaction, hasDatabase, dbQuery } from "@/lib/db";
import { addDaysISO, parseISODate, todayISO } from "@/lib/format";
import { getSessionUser } from "@/lib/auth-server";
import { BookingError, reserveRoom } from "@/lib/booking";
import { clientIp, originAllowed } from "@/lib/request";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^\S+@\S+\.\S+$/;
const IDEMPOTENCY = /^[A-Za-z0-9_-]{8,128}$/;

type BookedRow = {
  id: string;
  code: string;
  nights: number;
  room_total: number;
  tax_total: number;
  total: number;
  status: string;
  check_in: string;
  check_out: string;
  rooms: number;
};

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function integer(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function nightsBetween(checkIn: string, checkOut: string) {
  const start = parseISODate(checkIn)?.getTime();
  const end = parseISODate(checkOut)?.getTime();
  if (start === undefined || end === undefined || end <= start) return 0;
  return Math.round((end - start) / 86_400_000);
}

function bookingResponse(row: BookedRow, duplicate = false) {
  return {
    booking: {
      id: row.id,
      code: row.code,
      nights: row.nights,
      roomTotal: row.room_total,
      taxTotal: row.tax_total,
      total: row.total,
      currency: "VND",
      status: row.status,
      checkIn: row.check_in,
      checkOut: row.check_out,
      rooms: row.rooms,
    },
    duplicate,
  };
}

const BOOKING_COLUMNS = `id, code, nights, room_total, tax_total, total, status,
  check_in::text as check_in, check_out::text as check_out, rooms`;

export async function POST(request: Request) {
  if (!originAllowed(request)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  const limit = rateLimit(`booking:${clientIp(request)}`, 20, 10 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const hotelId = text(body.hotelId);
  const roomTypeId = text(body.roomTypeId);
  const checkIn = text(body.checkIn);
  const checkOut = text(body.checkOut);
  const guestName = text(body.guestName);
  const guestEmail = text(body.guestEmail).toLowerCase();
  const guestPhone = text(body.guestPhone);
  const specialRequests = text(body.requests).slice(0, 1000);
  const arrivalTime = text(body.arrivalTime).slice(0, 50);
  const guests = integer(body.guests, 0);
  const rooms = integer(body.rooms, 0);
  const nights = nightsBetween(checkIn, checkOut);
  const idempotencyKey = text(request.headers.get("idempotency-key") ?? body.idempotencyKey);

  if (!UUID.test(hotelId) || !UUID.test(roomTypeId)) {
    return NextResponse.json({ error: "invalid_hotel_or_room" }, { status: 400 });
  }
  if (!parseISODate(checkIn) || !parseISODate(checkOut) || nights < 1 || nights > 30) {
    return NextResponse.json({ error: "invalid_dates" }, { status: 400 });
  }
  if (checkIn < todayISO()) {
    return NextResponse.json({ error: "past_check_in" }, { status: 400 });
  }
  if (checkIn > addDaysISO(todayISO(), 730)) {
    return NextResponse.json({ error: "too_far_in_advance" }, { status: 400 });
  }
  if (guests < 1 || guests > 8 || rooms < 1 || rooms > 5) {
    return NextResponse.json({ error: "invalid_occupancy" }, { status: 400 });
  }
  if (guestName.length < 2 || guestName.length > 120) {
    return NextResponse.json({ error: "invalid_guest_name" }, { status: 400 });
  }
  if (!EMAIL.test(guestEmail)) {
    return NextResponse.json({ error: "invalid_email" }, { status: 400 });
  }
  if (idempotencyKey && !IDEMPOTENCY.test(idempotencyKey)) {
    return NextResponse.json({ error: "invalid_idempotency_key" }, { status: 400 });
  }

  if (!hasDatabase()) {
    return NextResponse.json({ error: "database_unavailable" }, { status: 503 });
  }

  try {
    const result = await withTransaction(async (client) => {
      if (idempotencyKey) {
        const existing = await client.query<BookedRow>(
          `select ${BOOKING_COLUMNS} from bookings
           where user_id = $1 and idempotency_key = $2 limit 1`,
          [user.id, idempotencyKey],
        );
        if (existing.rows[0]) return { row: existing.rows[0], duplicate: true };
      }

      const rate = await reserveRoom(
        client,
        hotelId,
        roomTypeId,
        checkIn,
        checkOut,
        rooms,
        guests,
      );

      if (idempotencyKey) {
        const raced = await client.query<BookedRow>(
          `select ${BOOKING_COLUMNS} from bookings
           where user_id = $1 and idempotency_key = $2 limit 1`,
          [user.id, idempotencyKey],
        );
        if (raced.rows[0]) return { row: raced.rows[0], duplicate: true };
      }

      const roomTotal = rate.price * nights * rooms;
      const taxTotal = Math.round(roomTotal * rate.taxRate);
      const total = roomTotal + taxTotal;
      const id = randomUUID();
      const code = `SB-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`;

      const inserted = await client.query<BookedRow>(
        `insert into bookings
          (id, code, user_id, hotel_id, room_type_id, check_in, check_out, nights, guests, rooms,
           room_total, tax_total, total, status, guest_name, guest_email, guest_phone,
           special_requests, arrival_time, source, idempotency_key, refundable)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'confirmed',
                 $14, $15, $16, $17, $18, 'web', $19, $20)
         returning ${BOOKING_COLUMNS}`,
        [
          id,
          code,
          user.id,
          hotelId,
          roomTypeId,
          checkIn,
          checkOut,
          nights,
          guests,
          rooms,
          roomTotal,
          taxTotal,
          total,
          guestName,
          guestEmail,
          guestPhone || null,
          specialRequests || null,
          arrivalTime || null,
          idempotencyKey || null,
          rate.refundable,
        ],
      );

      await client.query(
        `insert into booking_events (booking_id, event_type, actor_id, metadata)
         values ($1, 'created', $2, $3::jsonb)`,
        [id, user.id, JSON.stringify({ rooms, nights, total })],
      );
      await client.query(
        `insert into notification_outbox (booking_id, user_id, template, recipient, payload)
         values ($1, $2, 'booking_confirmed', $3, $4::jsonb)`,
        [
          id,
          user.id,
          guestEmail,
          JSON.stringify({ code, hotelId, roomTypeId, checkIn, checkOut, nights, rooms, total }),
        ],
      );

      return { row: inserted.rows[0], duplicate: false };
    });

    return NextResponse.json(bookingResponse(result.row, result.duplicate), {
      status: result.duplicate ? 200 : 201,
    });
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.code, ...error.details },
        { status: error.status },
      );
    }

    if ((error as { code?: string }).code === "23505" && idempotencyKey) {
      const existing = await dbQuery<BookedRow>(
        `select ${BOOKING_COLUMNS} from bookings
         where user_id = $1 and idempotency_key = $2 limit 1`,
        [user.id, idempotencyKey],
      );
      if (existing[0]) return NextResponse.json(bookingResponse(existing[0], true));
      return NextResponse.json({ error: "idempotency_conflict" }, { status: 409 });
    }

    console.error("[api/bookings] insert failed:", error);
    return NextResponse.json({ error: "booking_failed" }, { status: 500 });
  }
}
