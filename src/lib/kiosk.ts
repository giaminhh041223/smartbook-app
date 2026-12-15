import "server-only";
import { withTransaction } from "./db";
import { TransportError } from "./transport";

// BR-12: kiosk mode at the front desk of a property with a lobby. The guest types the booking
// code, is checked in and sees the room and the pickup time. It is simulated on the web: the
// kiosk is a page of the property's own host account, so a code of another property never works.

export class KioskError extends TransportError {}

export type KioskResult = {
  code: string;
  guestName: string;
  alreadyCheckedIn: boolean;
  checkedInAt: string;
  rooms: { name: string; quantity: number; checkIn: string; checkOut: string }[];
  rides: { pickupTime: string; status: string; driverName: string | null; driverPhone: string | null; plateNumber: string | null }[];
};

const CODE = /^[A-Z0-9-]{6,24}$/;

export async function kioskCheckIn(input: { hostId: string; code: string; now?: Date }): Promise<KioskResult> {
  const code = input.code.trim().toUpperCase();
  if (!CODE.test(code)) throw new KioskError("invalid_code", 400);
  const now = input.now ?? new Date();

  return withTransaction(async (client) => {
    const found = await client.query<{ id: string; status: string; guest_name: string; checked_in_at: Date | null }>(
      `select b.id, b.status, b.guest_name, b.checked_in_at
       from bookings b
       where b.code = $1
         and b.hotel_id in (select hotel_id from host_properties where host_id = $2 and hotel_id is not null)
       for update of b`,
      [code, input.hostId],
    );
    const booking = found.rows[0];
    // The same answer for a code that does not exist and one that belongs to another property.
    if (!booking) throw new KioskError("booking_not_found", 404);
    if (!["confirmed", "partially_cancelled", "completed"].includes(booking.status)) {
      throw new KioskError("booking_not_active", 409, { status: booking.status });
    }

    const rooms = await client.query<{ name: string; quantity: number; check_in: string; check_out: string }>(
      `select rt.name, i.quantity::int as quantity, i.check_in::text, i.check_out::text
       from booking_items i join room_types rt on rt.id = i.room_type_id
       where i.booking_id = $1 and i.item_type = 'ROOM' and i.status in ('CONFIRMED', 'COMPLETED')
       order by i.check_in, rt.name`,
      [booking.id],
    );
    if (!rooms.rows.length) throw new KioskError("booking_not_active", 409, { status: booking.status });

    const today = (await client.query<{ day: string }>("select (($1::timestamptz) at time zone 'Asia/Ho_Chi_Minh')::date::text as day", [now])).rows[0].day;
    const first = rooms.rows.reduce((min, row) => (row.check_in < min ? row.check_in : min), rooms.rows[0].check_in);
    const last = rooms.rows.reduce((max, row) => (row.check_out > max ? row.check_out : max), rooms.rows[0].check_out);
    if (today < first) throw new KioskError("too_early", 409, { checkIn: first });
    if (today >= last) throw new KioskError("stay_over", 409, { checkOut: last });

    const already = Boolean(booking.checked_in_at);
    const stamped = await client.query<{ checked_in_at: Date }>(
      `update bookings set checked_in_at = coalesce(checked_in_at, $2::timestamptz),
                           checked_in_via = coalesce(checked_in_via, 'KIOSK')
       where id = $1 returning checked_in_at`,
      [booking.id, now],
    );
    if (!already) {
      await client.query(
        `insert into booking_events (booking_id, event_type, actor_id, metadata)
         values ($1, 'checked_in', $2, $3::jsonb)`,
        [booking.id, input.hostId, JSON.stringify({ via: "KIOSK" })],
      );
    }

    const rides = await client.query<{ pickup_time: Date; status: string; driver_name: string | null; driver_phone: string | null; plate: string | null }>(
      `select t.pickup_time, t.status, d.name as driver_name, d.phone as driver_phone, v.plate_number as plate
       from booking_items i
       join trips t on t.item_id = i.id
       left join drivers d on d.id = t.driver_id
       left join vehicles v on v.id = t.vehicle_id
       where i.booking_id = $1 and i.item_type = 'RIDE' and i.status in ('PENDING', 'CONFIRMED', 'COMPLETED')
         and t.status not in ('CANCELLED', 'DECLINED')
       order by t.pickup_time`,
      [booking.id],
    );

    return {
      code,
      guestName: booking.guest_name,
      alreadyCheckedIn: already,
      checkedInAt: new Date(stamped.rows[0].checked_in_at).toISOString(),
      rooms: rooms.rows.map((row) => ({ name: row.name, quantity: row.quantity, checkIn: row.check_in, checkOut: row.check_out })),
      rides: rides.rows.map((row) => ({
        pickupTime: new Date(row.pickup_time).toISOString(),
        status: row.status,
        driverName: row.driver_name,
        driverPhone: row.driver_phone,
        plateNumber: row.plate,
      })),
    };
  });
}
