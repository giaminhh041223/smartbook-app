import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { getSessionUser } from "@/lib/auth-server";
import { addDaysISO, isValidISODate, todayISO } from "@/lib/format";
import { originAllowed } from "@/lib/request";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(request: Request) {
  if (!originAllowed(request)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const limit = rateLimit(`calendar:${user.id}`, 240, 60 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const roomTypeId = text(body.roomTypeId);
  const date = text(body.date);
  const available = body.available === true;

  if (!UUID.test(roomTypeId)) {
    return NextResponse.json({ error: "invalid_room" }, { status: 400 });
  }
  if (!isValidISODate(date) || date < todayISO() || date > addDaysISO(todayISO(), 365)) {
    return NextResponse.json({ error: "invalid_date" }, { status: 400 });
  }

  try {
    const result = await withTransaction(async (client) => {
      const rows = await client.query<{ host_id: string; rooms_left: number }>(
        `select hp.host_id, rt.rooms_left
         from room_types rt
         join host_rooms hr on hr.room_type_id = rt.id
         join host_properties hp on hp.id = hr.host_property_id
         where rt.id = $1 limit 1`,
        [roomTypeId],
      );
      const room = rows.rows[0];
      if (!room) return null;
      if (room.host_id !== user.id && user.role !== "admin") {
        throw new Error("forbidden");
      }

      const inventory = available ? room.rooms_left : 0;
      await client.query(
        `insert into calendar_days (room_type_id, date, available, inventory)
         values ($1, $2, $3, $4)
         on conflict (room_type_id, date)
         do update set available = excluded.available, inventory = excluded.inventory`,
        [roomTypeId, date, available, inventory],
      );

      return { roomTypeId, date, available, inventory };
    });

    if (!result) {
      return NextResponse.json({ error: "room_not_found" }, { status: 404 });
    }
    return NextResponse.json({ calendar: result });
  } catch (error) {
    if (error instanceof Error && error.message === "forbidden") {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    console.error("[api/host-calendar] failed:", error);
    return NextResponse.json({ error: "calendar_failed" }, { status: 500 });
  }
}
