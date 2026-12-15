// Saved guest details, allotments, suggestions and the kiosk through the running app (report
// BR-10, BR-08, BR-03, BR-12). Needs a running server and a test database. Run:
//   BASE_URL=... SMOKE_EMAIL=... SMOKE_PASSWORD=... SMARTBOOK_DEMO_ADMIN_EMAIL=...
//   SMARTBOOK_DEMO_ADMIN_PASSWORD=... DATABASE_URL=... node scripts/test-requirements-flow.mjs
import assert from "node:assert/strict";
import { randomBytes, scrypt } from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import { Client } from "pg";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config();

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const guestEmail = process.env.SMOKE_EMAIL;
const guestPassword = process.env.SMOKE_PASSWORD;
const adminEmail = process.env.SMARTBOOK_DEMO_ADMIN_EMAIL;
const adminPassword = process.env.SMARTBOOK_DEMO_ADMIN_PASSWORD;
const connectionString = process.env.DATABASE_URL;
if (!guestEmail || !guestPassword || !adminEmail || !adminPassword || !connectionString) {
  console.error("Cần SMOKE_*, SMARTBOOK_DEMO_ADMIN_* và DATABASE_URL.");
  process.exit(1);
}

const run = Date.now();
const hostEmail = `req-${run}@example.invalid`;
const hostPassword = `Req-${run}-pw`;
const day = (offset) => new Date(Date.now() + 7 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
const db = new Client({
  connectionString,
  ssl: connectionString.includes("sslmode=") ? undefined : { rejectUnauthorized: false },
});

function hashPassword(value) {
  const salt = randomBytes(16);
  return new Promise((resolve, reject) => {
    scrypt(value, salt, 64, { N: 16_384, r: 8, p: 1 }, (error, key) => {
      if (error) reject(error);
      else resolve(["scrypt", 16_384, 8, 1, salt.toString("base64url"), key.toString("base64url")].join("$"));
    });
  });
}

async function login(email, password) {
  const response = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200, `login failed for ${email}`);
  const cookie = (response.headers.getSetCookie().find((item) => item.startsWith("smartbook_session=")) ?? "").split(";")[0];
  assert.ok(cookie, "session cookie missing");
  return cookie;
}

const session = (cookie) => async (pathname, init = {}) => {
  const response = await fetch(`${BASE}${pathname}`, {
    redirect: "manual",
    ...init,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let data = {};
  try { data = JSON.parse(text); } catch { /* an HTML page */ }
  return { response, data, text };
};
const post = (body) => ({ method: "POST", body: JSON.stringify(body) });
const REDIRECT = [302, 303, 307, 308];

// The booking route limits each address; a documentation address of our own keeps this run apart from the other suites.
const ip = `198.51.100.${run % 250}`;
const made = { users: [], hotels: [], bookings: [] };
try {
  await db.connect();
  const guest = session(await login(guestEmail, guestPassword));
  const anonymous = session(null);
  const guestId = (await db.query("select id from users where email = $1", [guestEmail])).rows[0].id;

  // ------------------------------------------------------------ fixtures: a property with one room
  const destination = (await db.query("select id, lat, lng from destinations order by slug limit 1")).rows[0];
  const hotelId = (await db.query(
    `insert into hotels (slug, name, destination_id, type, stars, rating, address, lat, lng, description, price_from, original_price_from)
     values ($1, $2, $3, 'hotel', 3, 8, 'x', $4, $5, 'x', 100000, 100000) returning id`,
    [`e2e-req-${run}`, `E2E Req ${run}`, destination.id, destination.lat, destination.lng])).rows[0].id;
  made.hotels.push(hotelId);
  const roomId = (await db.query(
    `insert into room_types (hotel_id, name, size_m2, bed, price, original_price, rooms_left, max_guests, tax_rate, refundable)
     values ($1, 'Req', 20, 'Double', 100000, 100000, 2, 2, 0.1, true) returning id`, [hotelId])).rows[0].id;
  await db.query("insert into hotel_images (hotel_id, url, alt) values ($1, '/demo.jpg', 'x')", [hotelId]);
  const hostId = (await db.query(
    "insert into users (email, full_name, role, password_hash) values ($1, 'E2E Req', 'host', $2) returning id",
    [hostEmail, await hashPassword(hostPassword)])).rows[0].id;
  made.users.push(hostId);
  const propertyId = (await db.query("insert into host_properties (host_id, hotel_id, name, type, address, city, status) values ($1, $2, 'E2E', 'hotel', 'a', 'b', 'live') returning id", [hostId, hotelId])).rows[0].id;
  await db.query("insert into host_rooms (host_property_id, name, price, inventory, room_type_id) values ($1, 'Req', 100000, 2, $2)", [propertyId, roomId]);
  const host = session(await login(hostEmail, hostPassword));

  // ------------------------------------------------------------ BR-10
  assert.equal((await anonymous("/api/account/profile")).response.status, 401);
  assert.equal((await anonymous("/api/account/profile", { method: "PUT", body: "{}" })).response.status, 401);
  assert.equal((await guest("/api/account/profile")).data.profile, null);
  const noConsent = await guest("/api/account/profile", { method: "PUT", body: JSON.stringify({ fullName: "Khách Thử", email: "k@example.test" }) });
  assert.equal(noConsent.data.error, "consent_required");
  assert.equal((await guest("/api/account/profile", { method: "PUT", body: JSON.stringify({ fullName: "K", email: "k@example.test", consent: true }) })).data.error, "invalid_guest_name");
  const savedProfile = await guest("/api/account/profile", { method: "PUT", body: JSON.stringify({ fullName: "Khách Thử", email: "k@example.test", phone: "0901234567", consent: true }) });
  assert.equal(savedProfile.response.status, 200, JSON.stringify(savedProfile.data));
  assert.equal((await guest("/api/account/profile")).data.profile.phone, "0901234567");
  const account = await guest("/account");
  assert.equal(account.response.status, 200);
  assert.match(account.text, /guest-profile-form/);
  assert.equal((await host("/api/account/profile")).data.profile, null, "another account does not see it");
  const checkIn = day(30);
  const checkOut = day(31);
  const bookingBody = (over = {}) => ({
    hotelId, items: [{ roomTypeId: roomId, quantity: 1 }], checkIn, checkOut, guests: 2, guestName: "Khách Thử", guestEmail: "k@example.test",
    guestPhone: "0901234567", ...over,
  });
  const form = await guest(`/booking/e2e-req-${run}?checkin=${checkIn}&checkout=${checkOut}&adults=2&children=0&rooms=1&sel=${roomId}:1`);
  assert.equal(form.response.status, 200);
  assert.match(form.text, /Khách Thử/, "the booking form is filled in from the saved details");
  assert.match(form.text, /save-profile/);
  assert.equal((await guest("/api/account/profile", { method: "DELETE" })).data.deleted, true);
  assert.equal((await guest("/api/account/profile")).data.profile, null, "consent withdrawn: the details are gone");
  const withSave = await guest("/api/bookings", { ...post(bookingBody({ saveProfile: true })), headers: { "Idempotency-Key": `req-${run}-a`, "X-Forwarded-For": ip } });
  assert.equal(withSave.response.status, 201, JSON.stringify(withSave.data));
  made.bookings.push(withSave.data.booking.id);
  assert.equal((await guest("/api/account/profile")).data.profile.fullName, "Khách Thử", "a ticked box at checkout saves the details");
  await guest("/api/account/profile", { method: "DELETE" });
  const without = await guest("/api/bookings", { ...post(bookingBody({ checkIn: day(40), checkOut: day(41) })), headers: { "Idempotency-Key": `req-${run}-b`, "X-Forwarded-For": ip } });
  assert.equal(without.response.status, 201, JSON.stringify(without.data));
  made.bookings.push(without.data.booking.id);
  assert.equal((await guest("/api/account/profile")).data.profile, null, "an unticked box saves nothing");
  console.log("PASS  BR-10: saved details need consent, prefill the form and can be deleted");

  // ------------------------------------------------------------ BR-03: both rooms held for the dates
  const second = await guest("/api/bookings", { ...post(bookingBody({ items: [{ roomTypeId: roomId, quantity: 1 }] })), headers: { "Idempotency-Key": `req-${run}-c`, "X-Forwarded-For": ip } });
  assert.equal(second.response.status, 201, JSON.stringify(second.data));
  made.bookings.push(second.data.booking.id);
  const sold = await guest("/api/bookings", { ...post(bookingBody()), headers: { "Idempotency-Key": `req-${run}-d`, "X-Forwarded-For": ip } });
  assert.equal(sold.response.status, 409);
  assert.equal(sold.data.error, "not_available");
  const params = `checkin=${checkIn}&checkout=${checkOut}&adults=2&children=0&rooms=1`;
  const gone = await guest(`/booking/e2e-req-${run}?${params}&sel=${roomId}:1`);
  assert.equal(gone.response.status, 200);
  assert.match(gone.text, /selection-issue/);
  assert.match(gone.text, /alternative-dates/, "other dates are offered when the room is gone");
  assert.ok(gone.text.includes(`checkin=${day(31)}`) || gone.text.includes(`checkin=${day(29)}`), "the nearest free nights are linked");
  const hotelPage = await guest(`/hotel/e2e-req-${run}?${params}`);
  assert.equal(hotelPage.response.status, 200);
  assert.match(hotelPage.text, /data-testid="alternatives"/);
  console.log("PASS  BR-03: a sold-out choice comes with other dates");

  // ------------------------------------------------------------ BR-08
  assert.equal((await anonymous("/api/host/allotments", post({}))).response.status, 401);
  assert.equal((await guest("/api/host/allotments", post({ roomTypeId: roomId }))).response.status, 403);
  assert.equal((await host("/api/host/allotments", post({ roomTypeId: "x" }))).response.status, 400);
  const declared = await host("/api/host/allotments", post({ roomTypeId: roomId, startDate: day(50), endDate: day(52), rooms: 1, note: "Kênh khác" }));
  assert.equal(declared.response.status, 201, JSON.stringify(declared.data));
  const stock = (await db.query("select count(*)::int as n from calendar_days where room_type_id = $1 and inventory = 1", [roomId])).rows[0].n;
  assert.equal(stock, 3);
  assert.equal((await host("/api/host/allotments", post({ roomTypeId: roomId, startDate: day(51), endDate: day(53), rooms: 1 }))).data.error, "allotment_overlap");
  assert.equal((await host("/api/host/allotments", post({ roomTypeId: roomId, startDate: day(60), endDate: day(61), rooms: 9 }))).data.error, "allotment_exceeds_stock");
  const calendar = await host("/host/calendar");
  assert.equal(calendar.response.status, 200);
  assert.match(calendar.text, /allotment-row/);
  assert.equal((await guest(`/api/host/allotments/${declared.data.allotment.id}`, { method: "DELETE" })).response.status, 403);
  assert.equal((await host(`/api/host/allotments/${declared.data.allotment.id}`, { method: "DELETE" })).response.status, 200);
  assert.equal((await db.query("select count(*)::int as n from calendar_days where room_type_id = $1 and inventory is not null", [roomId])).rows[0].n, 0);
  console.log("PASS  BR-08: the host declares and cancels an allotment");

  // ------------------------------------------------------------ BR-12
  const stay = (await db.query(
    `insert into bookings (code, user_id, hotel_id, room_type_id, check_in, check_out, nights, guests, rooms, room_total, tax_total, total, status, guest_name, guest_email, channel)
     values ($1, $2, $3, $4, $5::date, $6::date, 1, 2, 1, 100000, 10000, 110000, 'confirmed', 'Khách Kiosk', 'kiosk@example.test', 'ONLINE') returning id`,
    [`KSK${run}`.slice(0, 14), guestId, hotelId, roomId, day(0), day(1)])).rows[0].id;
  made.bookings.push(stay);
  await db.query(
    `insert into booking_items (booking_id, item_type, room_type_id, check_in, check_out, quantity, unit_price, line_total, tax_total, status)
     values ($1, 'ROOM', $2, $3::date, $4::date, 1, 100000, 100000, 10000, 'CONFIRMED')`, [stay, roomId, day(0), day(1)]);
  const code = (await db.query("select code from bookings where id = $1", [stay])).rows[0].code;
  assert.equal((await anonymous("/api/host/kiosk/check-in", post({ code }))).response.status, 401);
  assert.equal((await guest("/api/host/kiosk/check-in", post({ code }))).response.status, 403);
  assert.equal((await host("/api/host/kiosk/check-in", post({ code: "SB-NOT-A-CODE" }))).data.error, "booking_not_found");
  const checked = await host("/api/host/kiosk/check-in", post({ code }));
  assert.equal(checked.response.status, 200, JSON.stringify(checked.data));
  assert.equal(checked.data.checkIn.guestName, "Khách Kiosk");
  assert.equal(checked.data.checkIn.alreadyCheckedIn, false);
  assert.equal((await host("/api/host/kiosk/check-in", post({ code: code.toLowerCase() }))).data.checkIn.alreadyCheckedIn, true);
  assert.equal((await host("/host/kiosk")).response.status, 200);
  assert.ok(REDIRECT.includes((await anonymous("/host/kiosk")).response.status));
  console.log("PASS  BR-12: the kiosk checks a guest in by booking code");
  console.log("\nRequirements flow passed.");
} finally {
  try {
    const ids = made.bookings;
    if (ids.length) {
      await db.query("delete from notification_outbox where booking_id = any($1::uuid[])", [ids]);
      await db.query("delete from booking_events where booking_id = any($1::uuid[])", [ids]);
      await db.query("delete from payments where booking_id = any($1::uuid[])", [ids]);
      await db.query("delete from bookings where id = any($1::uuid[])", [ids]);
    }
    await db.query("delete from guest_profiles where user_id = (select id from users where email = $1)", [guestEmail]);
    if (made.hotels.length) {
      await db.query("delete from room_allotments where room_type_id in (select id from room_types where hotel_id = any($1::uuid[]))", [made.hotels]);
      await db.query("delete from host_properties where hotel_id = any($1::uuid[])", [made.hotels]);
      await db.query("delete from hotels where id = any($1::uuid[])", [made.hotels]);
    }
    if (made.users.length) await db.query("delete from users where id = any($1::uuid[])", [made.users]);
  } catch (error) {
    console.warn("cleanup incomplete:", error.message);
  }
  await db.end().catch(() => undefined);
}
