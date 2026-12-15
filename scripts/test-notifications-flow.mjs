// Reminders and delivery through the running app: a paid booking that starts tomorrow gets a
// check-in reminder, and the scheduler endpoint sends the SMS through the simulated provider.
// Needs a running server with CRON_SECRET and a test database. Run:
//   BASE_URL=... CRON_SECRET=... DATABASE_URL=... node scripts/test-notifications-flow.mjs
import assert from "node:assert/strict";
import path from "node:path";
import dotenv from "dotenv";
import { Client } from "pg";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config();

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const secret = process.env.CRON_SECRET;
const connectionString = process.env.DATABASE_URL;
if (!secret || !connectionString) {
  console.error("Cần CRON_SECRET và DATABASE_URL.");
  process.exit(1);
}

const run = Date.now();
const db = new Client({
  connectionString,
  ssl: connectionString.includes("sslmode=") ? undefined : { rejectUnauthorized: false },
});

const made = { hotels: [], bookings: [] };
try {
  await db.connect();
  const sweep = (token) => fetch(`${BASE}/api/internal/hold-sweep`, {
    method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(60_000),
  });
  assert.equal((await sweep(null)).status, 401);
  assert.equal((await sweep("wrong")).status, 401);

  const destination = (await db.query("select id, lat, lng from destinations order by slug limit 1")).rows[0];
  const hotelId = (await db.query(
    `insert into hotels (slug, name, destination_id, type, stars, rating, address, lat, lng, description, price_from, original_price_from)
     values ($1, $2, $3, 'hotel', 3, 8, 'x', $4, $5, 'x', 100000, 100000) returning id`,
    [`e2e-note-${run}`, `E2E Notify ${run}`, destination.id, destination.lat, destination.lng])).rows[0].id;
  made.hotels.push(hotelId);
  const roomId = (await db.query(
    `insert into room_types (hotel_id, name, size_m2, bed, price, original_price, rooms_left, max_guests, tax_rate, refundable)
     values ($1, 'Note', 20, 'Double', 100000, 100000, 3, 2, 0.1, true) returning id`, [hotelId])).rows[0].id;
  const tomorrow = new Date(Date.now() + 7 * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
  const booking = (await db.query(
    `insert into bookings (code, hotel_id, room_type_id, check_in, check_out, nights, guests, rooms, room_total, tax_total, total,
                           status, guest_name, guest_email, guest_phone, channel)
     values ($1, $2, $3, $4::date, $4::date + 1, 1, 2, 1, 100000, 10000, 110000, 'confirmed', 'E2E', null, '0900123456', 'ONLINE') returning id`,
    [`NTF${run}`.slice(0, 12), hotelId, roomId, tomorrow])).rows[0].id;
  made.bookings.push(booking);
  await db.query(
    `insert into booking_items (booking_id, item_type, room_type_id, check_in, check_out, quantity, unit_price, line_total, tax_total, status)
     values ($1, 'ROOM', $2, $3::date, $3::date + 1, 1, 100000, 100000, 10000, 'CONFIRMED')`, [booking, roomId, tomorrow]);

  const response = await sweep(secret);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.ok(result.notifications, "the sweep also runs the notification job");
  // The server's own timer may have queued it a moment earlier, so only the end state is checked.
  const sms = (await db.query("select status, provider_ref, body from notification_outbox where booking_id = $1 and channel = 'sms'", [booking])).rows;
  assert.equal(sms.length, 1);
  assert.equal(sms[0].status, "sent");
  assert.match(sms[0].provider_ref, /^SIM-SMS-/);
  assert.match(sms[0].body, new RegExp(`NTF${run}`.slice(0, 12)));
  const again = await (await sweep(secret)).json();
  assert.equal((await db.query("select count(*)::int as n from notification_outbox where booking_id = $1", [booking])).rows[0].n, 1, "no second reminder");
  assert.equal(again.notifications.reminders.checkin, 0);
  console.log("PASS  the scheduler queues the check-in reminder once and sends the SMS");
  console.log("\nNotifications flow passed.");
} finally {
  try {
    if (made.bookings.length) {
      await db.query("delete from notification_outbox where booking_id = any($1::uuid[])", [made.bookings]);
      await db.query("delete from bookings where id = any($1::uuid[])", [made.bookings]);
    }
    if (made.hotels.length) await db.query("delete from hotels where id = any($1::uuid[])", [made.hotels]);
  } catch (error) {
    console.warn("cleanup incomplete:", error.message);
  }
  await db.end().catch(() => undefined);
}
