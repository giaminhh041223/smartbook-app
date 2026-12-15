import "server-only";
import { dbQuery } from "../db";

// Reminders are queued once: dedupe_key is unique, so running the job every 30 seconds never
// queues a second one. The guest gets an e-mail and, when a phone number is known, an SMS.

/** Pickup reminders go out this long before the pickup time. */
export const PICKUP_REMINDER_HOURS = 24;
/** Check-in reminders go out on the day before the stay and on the day itself. */
const VN = "Asia/Ho_Chi_Minh";

export async function queueReminders(now = new Date()) {
  // Check-in: the earliest paid room of a booking starts today or tomorrow (Vietnam time).
  const checkin = await dbQuery<{ n: number }>(
    `with due as (
       select b.id, b.user_id, b.code, b.guest_email, b.guest_phone, min(i.check_in) as check_in
       from bookings b join booking_items i on i.booking_id = b.id
       where b.status in ('confirmed', 'partially_cancelled') and b.channel = 'ONLINE'
         and i.item_type = 'ROOM' and i.status = 'CONFIRMED'
       group by b.id
       having min(i.check_in) between ($1::timestamptz at time zone '${VN}')::date
                                  and ($1::timestamptz at time zone '${VN}')::date + 1
     ), queued as (
       insert into notification_outbox (booking_id, user_id, channel, template, recipient, payload, dedupe_key, scheduled_at)
       select id, user_id, 'email', 'checkin_reminder', guest_email,
              jsonb_build_object('code', code, 'checkIn', check_in), 'checkin:' || id || ':email', $1::timestamptz
       from due where guest_email is not null
       union all
       select id, user_id, 'sms', 'checkin_reminder', guest_phone,
              jsonb_build_object('code', code, 'checkIn', check_in), 'checkin:' || id || ':sms', $1::timestamptz
       from due where guest_phone is not null
       on conflict do nothing
       returning 1
     ) select count(*)::int as n from queued`,
    [now],
  );

  // Pickup: an assigned trip within the next day. The guest hears it with the driver's details,
  // and the driver gets a text of their own.
  const pickup = await dbQuery<{ n: number }>(
    `with due as (
       select t.id as trip_id, b.id, b.user_id, b.code, b.guest_email, b.guest_phone, t.pickup_time,
              d.name as driver_name, d.phone as driver_phone, v.plate_number
       from trips t
       join booking_items i on i.id = t.item_id and i.status = 'CONFIRMED'
       join bookings b on b.id = i.booking_id
       left join drivers d on d.id = t.driver_id
       left join vehicles v on v.id = t.vehicle_id
       where t.status = 'ASSIGNED'
         and t.pickup_time > $1::timestamptz
         and t.pickup_time <= $1::timestamptz + make_interval(hours => $2)
     ), queued as (
       insert into notification_outbox (booking_id, user_id, channel, template, recipient, payload, dedupe_key, scheduled_at)
       select id, user_id, 'email', 'pickup_reminder', guest_email,
              jsonb_build_object('code', code, 'pickupTime', pickup_time, 'driverName', driver_name,
                                 'driverPhone', driver_phone, 'plateNumber', plate_number), 'pickup:' || trip_id || ':email', $1::timestamptz
       from due where guest_email is not null
       union all
       select id, user_id, 'sms', 'pickup_reminder', guest_phone,
              jsonb_build_object('code', code, 'pickupTime', pickup_time, 'driverName', driver_name,
                                 'driverPhone', driver_phone, 'plateNumber', plate_number), 'pickup:' || trip_id || ':sms', $1::timestamptz
       from due where guest_phone is not null
       union all
       select id, null, 'sms', 'driver_pickup_reminder', driver_phone,
              jsonb_build_object('code', code, 'pickupTime', pickup_time), 'pickup:' || trip_id || ':driver', $1::timestamptz
       from due where driver_phone is not null
       on conflict do nothing
       returning 1
     ) select count(*)::int as n from queued`,
    [now, PICKUP_REMINDER_HOURS],
  );
  return { checkin: checkin[0]?.n ?? 0, pickup: pickup[0]?.n ?? 0 };
}
