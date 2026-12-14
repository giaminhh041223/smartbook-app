import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { getSessionUser } from "@/lib/auth-server";
import { BookingError } from "@/lib/booking";
import { parseISODate, todayISO } from "@/lib/format";
import { originAllowed } from "@/lib/request";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type CancelRow = {
  id: string;
  code: string;
  user_id: string;
  check_in: string;
  check_out: string;
  total: number;
  status: string;
  refund_total: number;
  refundable: boolean;
  guest_email: string;
  cancelled_at: string | null;
};

function refundFor(total: number, checkIn: string, refundable: boolean) {
  if (!refundable) return 0;
  const date = parseISODate(checkIn);
  if (!date) return 0;
  const hours = (date.getTime() - Date.now()) / 3_600_000;
  if (hours >= 48) return total;
  if (hours >= 24) return Math.round(total * 0.5);
  return 0;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const limit = rateLimit(`cancel:${user.id}`, 20, 60 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ error: "invalid_booking_id" }, { status: 400 });
  }

  let reason = "";
  try {
    const body = (await request.json()) as Record<string, unknown>;
    reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  } catch {
    // Cancellation reason is optional.
  }

  try {
    const result = await withTransaction(async (client) => {
      const rows = await client.query<CancelRow>(
        `select id, code, user_id, check_in::text as check_in, check_out::text as check_out,
                total, status, refund_total, refundable, guest_email,
                cancelled_at::text as cancelled_at
         from bookings where id = $1 for update`,
        [id],
      );
      const booking = rows.rows[0];
      if (!booking) throw new BookingError("booking_not_found", 404);
      if (booking.user_id !== user.id && user.role !== "admin") {
        throw new BookingError("forbidden", 403);
      }
      if (booking.status === "cancelled") {
        throw new BookingError("already_cancelled", 409);
      }
      if (booking.status !== "pending" && booking.status !== "confirmed") {
        throw new BookingError("not_cancellable", 409);
      }
      if (booking.check_in <= todayISO()) {
        throw new BookingError("cannot_cancel_after_checkin", 409);
      }

      const refundTotal = refundFor(booking.total, booking.check_in, booking.refundable);
      const updated = await client.query<CancelRow>(
        `update bookings
         set status = 'cancelled', cancelled_at = now(), cancelled_by = $2,
             cancellation_reason = $3, refund_total = $4
         where id = $1
         returning id, code, user_id, check_in::text as check_in, check_out::text as check_out,
                   total, status, refund_total, refundable, guest_email,
                   cancelled_at::text as cancelled_at`,
        [id, user.id, reason || null, refundTotal],
      );

      await client.query(
        `insert into booking_events (booking_id, event_type, actor_id, metadata)
         values ($1, 'cancelled', $2, $3::jsonb)`,
        [id, user.id, JSON.stringify({ refundTotal, reason: reason || null })],
      );
      await client.query(
        `insert into notification_outbox (booking_id, user_id, template, recipient, payload)
         values ($1, $2, 'booking_cancelled', $3, $4::jsonb)`,
        [
          id,
          user.id,
          booking.guest_email,
          JSON.stringify({ code: booking.code, refundTotal, reason: reason || null }),
        ],
      );

      if (user.role === "admin") {
        await client.query(
          `insert into admin_audit_log (actor_id, action, entity_type, entity_id, metadata)
           values ($1, 'booking_cancelled_by_admin', 'booking', $2, $3::jsonb)`,
          [user.id, id, JSON.stringify({ code: booking.code, refundTotal, reason: reason || null })],
        );
      }

      return updated.rows[0];
    });

    return NextResponse.json({
      booking: {
        id: result.id,
        code: result.code,
        status: result.status,
        refundTotal: result.refund_total,
        cancelledAt: result.cancelled_at,
      },
    });
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json({ error: error.code }, { status: error.status });
    }
    console.error("[api/bookings/cancel] failed:", error);
    return NextResponse.json({ error: "cancel_failed" }, { status: 500 });
  }
}
