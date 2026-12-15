import "server-only";
import { dbQuery, withTransaction } from "./db";
import { addDaysISO, isValidISODate, todayISO } from "./format";
import { getHoldStore } from "./holds";
import { TransportError } from "./transport";

// BR-08: a property that also sells rooms on other channels, or runs its own PMS, declares an
// allotment: the number of rooms of one type that SmartBook may sell on each night of a range.
// It is stored as a per-night stock in calendar_days.inventory, so search, holds and booking
// already respect it, and the declaration itself is kept here for the host to see and cancel.

export class AllotmentError extends TransportError {}

export type Allotment = {
  id: string;
  roomTypeId: string;
  roomName: string;
  startDate: string;
  endDate: string;
  rooms: number;
  note: string | null;
};

const MAX_DAYS = 365;

async function lockOwnedRoom(client: { query: (sql: string, args: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }, roomTypeId: string, userId: string, admin: boolean) {
  // The same lock reserveRoom and the calendar take, so a booking never sees half an allotment.
  const found = await client.query(
    `select hp.host_id, rt.rooms_left::int as base, rt.name
     from room_types rt
     join host_rooms hr on hr.room_type_id = rt.id
     join host_properties hp on hp.id = hr.host_property_id
     where rt.id = $1 limit 1 for update of rt`,
    [roomTypeId],
  );
  const room = found.rows[0] as { host_id: string; base: number; name: string } | undefined;
  if (!room) throw new AllotmentError("room_not_found", 404);
  if (room.host_id !== userId && !admin) throw new AllotmentError("forbidden", 403);
  return room;
}

export async function declareAllotment(input: {
  userId: string;
  admin?: boolean;
  roomTypeId: string;
  startDate: string;
  endDate: string;
  rooms: number;
  note?: string | null;
  today?: string;
}): Promise<Allotment> {
  const today = input.today ?? todayISO();
  if (!isValidISODate(input.startDate) || !isValidISODate(input.endDate) || input.startDate < today || input.endDate < input.startDate) {
    throw new AllotmentError("invalid_dates", 400);
  }
  if (input.endDate > addDaysISO(today, MAX_DAYS)) throw new AllotmentError("invalid_dates", 400);
  if (!Number.isInteger(input.rooms) || input.rooms < 0 || input.rooms > 1000) throw new AllotmentError("invalid_rooms", 400);
  const note = input.note?.trim().slice(0, 200) || null;

  return withTransaction(async (client) => {
    const room = await lockOwnedRoom(client, input.roomTypeId, input.userId, Boolean(input.admin));
    if (input.rooms > room.base) throw new AllotmentError("allotment_exceeds_stock", 409, { base: room.base });

    const overlap = await client.query<{ id: string }>(
      `select id from room_allotments
       where room_type_id = $1 and cancelled_at is null and start_date <= $3::date and end_date >= $2::date limit 1`,
      [input.roomTypeId, input.startDate, input.endDate],
    );
    if (overlap.rows[0]) throw new AllotmentError("allotment_overlap", 409, { allotmentId: overlap.rows[0].id });

    // The allotment may not go below what is already sold or being held on any night.
    const sold = await client.query<{ date: string; booked: number }>(
      `select d::date::text as date,
              coalesce((select sum(i.quantity) from booking_items i
                        where i.room_type_id = $1 and i.item_type = 'ROOM' and i.status = 'CONFIRMED'
                          and i.check_in <= d::date and i.check_out > d::date), 0)::int as booked
       from generate_series($2::date, $3::date, interval '1 day') d`,
      [input.roomTypeId, input.startDate, input.endDate],
    );
    const held = await getHoldStore().heldCounts(input.startDate, addDaysISO(input.endDate, 1)).catch(() => new Map<string, number>());
    for (const night of sold.rows) {
      const total = night.booked + (held.get(`${input.roomTypeId}|${night.date}`) ?? 0);
      if (total > input.rooms) {
        throw new AllotmentError("allotment_below_booked", 409, { date: night.date, booked: total });
      }
    }

    await client.query(
      `insert into calendar_days (room_type_id, date, available, inventory)
       select $1, d::date, true, $4 from generate_series($2::date, $3::date, interval '1 day') d
       on conflict (room_type_id, date) do update set inventory = excluded.inventory`,
      [input.roomTypeId, input.startDate, input.endDate, input.rooms],
    );
    const created = await client.query<{ id: string }>(
      `insert into room_allotments (room_type_id, start_date, end_date, rooms, note, created_by)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [input.roomTypeId, input.startDate, input.endDate, input.rooms, note, input.userId],
    );
    return {
      id: created.rows[0].id, roomTypeId: input.roomTypeId, roomName: room.name,
      startDate: input.startDate, endDate: input.endDate, rooms: input.rooms, note,
    };
  });
}

/** The nights go back to the room's default stock. */
export async function cancelAllotment(input: { userId: string; admin?: boolean; allotmentId: string; today?: string }) {
  const today = input.today ?? todayISO();
  return withTransaction(async (client) => {
    const found = await client.query<{ room_type_id: string; start_date: string; end_date: string; cancelled_at: Date | null }>(
      "select room_type_id, start_date::text, end_date::text, cancelled_at from room_allotments where id = $1",
      [input.allotmentId],
    );
    const row = found.rows[0];
    if (!row) throw new AllotmentError("allotment_not_found", 404);
    await lockOwnedRoom(client, row.room_type_id, input.userId, Boolean(input.admin));
    const again = await client.query<{ cancelled_at: Date | null }>("select cancelled_at from room_allotments where id = $1 for update", [input.allotmentId]);
    if (again.rows[0]?.cancelled_at) return { id: input.allotmentId, already: true };
    await client.query("update room_allotments set cancelled_at = now() where id = $1", [input.allotmentId]);
    await client.query(
      `update calendar_days set inventory = null
       where room_type_id = $1 and date between greatest($2::date, $4::date) and $3::date`,
      [row.room_type_id, row.start_date, row.end_date, today],
    );
    return { id: input.allotmentId, already: false };
  });
}

/** Allotments that have not ended, for the rooms of the host's properties. */
export async function listAllotments(roomTypeIds: string[], today = todayISO()): Promise<Allotment[]> {
  if (!roomTypeIds.length) return [];
  const rows = await dbQuery<{ id: string; room_type_id: string; name: string; start_date: string; end_date: string; rooms: number; note: string | null }>(
    `select a.id, a.room_type_id, rt.name, a.start_date::text, a.end_date::text, a.rooms, a.note
     from room_allotments a join room_types rt on rt.id = a.room_type_id
     where a.room_type_id = any($1::uuid[]) and a.cancelled_at is null and a.end_date >= $2::date
     order by a.start_date, rt.name`,
    [roomTypeIds, today],
  );
  return rows.map((row) => ({
    id: row.id, roomTypeId: row.room_type_id, roomName: row.name, startDate: row.start_date, endDate: row.end_date, rooms: row.rooms, note: row.note,
  }));
}
