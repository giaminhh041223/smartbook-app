import "server-only";
import { dbQuery, heldRoomsJson } from "./db";
import { addDaysISO, todayISO } from "./format";
import { type Nightly, MAX_SHIFT_DAYS } from "./alternatives-plan";

/** Rooms still free on every night of [from, to), once paid bookings and live holds are counted. */
export async function getNightlyAvailability(hotelId: string, from: string, to: string): Promise<Nightly> {
  const rows = await dbQuery<{ room_type_id: string; date: string; free: number }>(
    `select rt.id as room_type_id, d::date::text as date,
            greatest(0, (case when cd.available is false then 0 else coalesce(cd.inventory, rt.rooms_left) end)
              - coalesce((select sum(i.quantity) from booking_items i
                          where i.room_type_id = rt.id and i.item_type = 'ROOM' and i.status = 'CONFIRMED'
                            and i.check_in <= d::date and i.check_out > d::date), 0)
              - coalesce((select sum((e->>'q')::int) from jsonb_array_elements($4::jsonb) e
                          where e->>'r' = rt.id::text and e->>'d' = d::date::text), 0))::int as free
     from room_types rt
     cross join generate_series($2::date, ($3::date - 1), interval '1 day') d
     left join calendar_days cd on cd.room_type_id = rt.id and cd.date = d::date
     where rt.hotel_id = $1`,
    [hotelId, from, to, await heldRoomsJson(from, to)],
  );
  const nightly: Nightly = {};
  for (const row of rows) (nightly[row.room_type_id] ??= {})[row.date] = row.free;
  return nightly;
}

/** The nights around a stay that the suggestions look at. */
export async function nightlyAround(hotelId: string, checkin: string, checkout: string) {
  const today = todayISO();
  const from = addDaysISO(checkin, -MAX_SHIFT_DAYS) < today ? today : addDaysISO(checkin, -MAX_SHIFT_DAYS);
  return getNightlyAvailability(hotelId, from, addDaysISO(checkout, MAX_SHIFT_DAYS));
}
