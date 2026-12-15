// Front desk and guarantee through the running app (report UC-06, UC-09, UC-12): the host
// books a walk-in, releases an unpaid hold and keeps a waitlist; a guest reports a room that
// is not there and the admin finds another one. Needs a running server and a test database. Run:
//   BASE_URL=... SMOKE_EMAIL=... SMOKE_PASSWORD=... SMARTBOOK_DEMO_ADMIN_EMAIL=...
//   SMARTBOOK_DEMO_ADMIN_PASSWORD=... DATABASE_URL=... node scripts/test-guarantee-flow.mjs
import assert from "node:assert/strict";
import { randomBytes, randomUUID, scrypt } from "node:crypto";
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
const hostEmail = `desk-${run}@example.invalid`;
const hostPassword = `Desk-${run}-pw`;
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

const made = { users: [], hotels: [], bookings: [] };
try {
  await db.connect();
  const guest = session(await login(guestEmail, guestPassword));
  const admin = session(await login(adminEmail, adminPassword));
  const anonymous = session(null);

  // ------------------------------------------------------------ fixtures: two nearby hotels
  const destination = (await db.query("select id, lat, lng from destinations order by slug limit 1")).rows[0];
  const hotel = async (slug, stars) => (await db.query(
    `insert into hotels (slug, name, destination_id, type, stars, rating, address, lat, lng, description, price_from, original_price_from)
     values ($1, $2, $3, 'hotel', $4, 8, 'x', $5, $6, 'x', 100000, 100000) returning id`,
    [`e2e-${slug}-${run}`, `E2E ${slug} ${run}`, destination.id, stars, destination.lat, destination.lng])).rows[0].id;
  const hotelA = await hotel("a", 3);
  const hotelB = await hotel("b", 4);
  made.hotels.push(hotelA, hotelB);
  const room = async (hotelId, name) => (await db.query(
    `insert into room_types (hotel_id, name, size_m2, bed, price, original_price, rooms_left, max_guests, tax_rate, refundable)
     values ($1, $2, 20, 'Double', 100000, 100000, 1, 2, 0.1, true) returning id`, [hotelId, name])).rows[0].id;
  const [walkRoom, holdRoom, guaranteeRoom] = [await room(hotelA, "Walk"), await room(hotelA, "Hold"), await room(hotelA, "Guarantee")];
  const altRoom = await room(hotelB, "Alt");
  const hostId = (await db.query(
    "insert into users (email, full_name, role, password_hash) values ($1, 'E2E Desk', 'host', $2) returning id",
    [hostEmail, await hashPassword(hostPassword)])).rows[0].id;
  made.users.push(hostId);
  await db.query("insert into host_properties (host_id, hotel_id, name, type, address, city, status) values ($1, $2, 'E2E', 'hotel', 'a', 'b', 'live')", [hostId, hotelA]);
  const host = session(await login(hostEmail, hostPassword));

  // ------------------------------------------------------------ access control
  const noSession = await anonymous("/host/front-desk");
  assert.ok(REDIRECT.includes(noSession.response.status), "the front desk needs a login");
  assert.equal((await guest("/api/host/front-desk/bookings", post({ roomTypeId: walkRoom }))).response.status, 403, "a guest cannot book at the desk");
  assert.equal((await anonymous("/api/host/front-desk/bookings", post({ roomTypeId: walkRoom }))).response.status, 401);
  assert.equal((await host(`/api/admin/incidents/${randomUUID()}`, post({ action: "confirm" }))).response.status, 403, "a host is not the admin");
  assert.equal((await guest(`/api/admin/incidents/${randomUUID()}/alternatives`)).response.status, 403);
  assert.equal((await admin(`/api/admin/incidents/${randomUUID()}`, post({ action: "confirm" }))).data.error, "incident_not_found");
  assert.equal((await host("/api/host/front-desk/bookings", post({ roomTypeId: "nope" }))).response.status, 400);
  console.log("PASS  front desk and incident routes check the role");

  // ------------------------------------------------------------ UC-06 walk-in
  const deskBody = (roomTypeId, over = {}) => post({
    roomTypeId, quantity: 1, guests: 2, checkIn: day(0), checkOut: day(1), channel: "WALK_IN",
    guest: { name: "Walk In Guest", phone: "0900000000", email: null }, ...over,
  });
  const badDates = await host("/api/host/front-desk/bookings", deskBody(walkRoom, { checkIn: day(-2) }));
  assert.equal(badDates.response.status, 400);
  assert.equal(badDates.data.error, "invalid_dates");
  const walk = await host("/api/host/front-desk/bookings", deskBody(walkRoom));
  assert.equal(walk.response.status, 201, JSON.stringify(walk.data));
  made.bookings.push(walk.data.booking.id);
  const walkRow = (await db.query("select status, channel, user_id, guest_email from bookings where id = $1", [walk.data.booking.id])).rows[0];
  assert.deepEqual([walkRow.status, walkRow.channel, walkRow.user_id, walkRow.guest_email], ["confirmed", "WALK_IN", null, null]);
  const soldOut = await host("/api/host/front-desk/bookings", deskBody(walkRoom));
  assert.equal(soldOut.response.status, 409);
  assert.equal(soldOut.data.error, "not_available");
  assert.equal(soldOut.data.reason, "sold_out");
  const page = await host("/host/front-desk");
  assert.equal(page.response.status, 200);
  assert.match(page.text, /desk-availability/);
  assert.match(page.text, new RegExp(walk.data.booking.code), "today's walk-in is listed");
  assert.match((await host("/host/reservations")).text, new RegExp(walk.data.booking.code));
  console.log("PASS  4c: a walk-in is booked at once; the sold-out room is refused");

  // ------------------------------------------------------------ UC-06 4a release
  const online = (roomTypeId, checkIn, checkOut, key) => guest("/api/bookings", {
    method: "POST", headers: { "Idempotency-Key": `guarantee-${run}-${key}` },
    body: JSON.stringify({ hotelId: hotelA, roomTypeId, checkIn, checkOut, guests: 2, rooms: 1, guestName: "Online Guest", guestEmail }),
  });
  const held = await online(holdRoom, day(5), day(7), "held");
  assert.equal(held.response.status, 201, JSON.stringify(held.data));
  made.bookings.push(held.data.booking.id);
  const blocked = await host("/api/host/front-desk/bookings", deskBody(holdRoom, { checkIn: day(5), checkOut: day(7) }));
  assert.equal(blocked.response.status, 409);
  assert.equal(blocked.data.reason, "releasable_holds");
  assert.equal(blocked.data.blockers[0].code, held.data.booking.code);
  const release = await host(`/api/host/front-desk/holds/${held.data.booking.id}/release`, post({ reason: "Không ai thanh toán" }));
  assert.equal(release.response.status, 200, JSON.stringify(release.data));
  assert.equal((await db.query("select status from bookings where id = $1", [held.data.booking.id])).rows[0].status, "expired");
  assert.equal((await guest(`/api/bookings/${held.data.booking.id}/pay`, post({}))).response.status, 409, "a released hold cannot be paid");
  const afterRelease = await host("/api/host/front-desk/bookings", deskBody(holdRoom, { checkIn: day(5), checkOut: day(7), channel: "PHONE" }));
  assert.equal(afterRelease.response.status, 201, JSON.stringify(afterRelease.data));
  made.bookings.push(afterRelease.data.booking.id);
  console.log("PASS  4a: an unpaid hold is released and the walk-in gets the room");

  // ------------------------------------------------------------ UC-06 4b protected hold + waitlist
  const paying = await online(holdRoom, day(10), day(12), "paying");
  assert.equal(paying.response.status, 201, JSON.stringify(paying.data));
  made.bookings.push(paying.data.booking.id);
  assert.equal((await guest(`/api/bookings/${paying.data.booking.id}/pay`, post({}))).response.status, 200);
  const protectedHold = await host("/api/host/front-desk/bookings", deskBody(holdRoom, { checkIn: day(10), checkOut: day(12) }));
  assert.equal(protectedHold.data.reason, "protected_holds");
  const refuse = await host(`/api/host/front-desk/holds/${paying.data.booking.id}/release`, post({}));
  assert.equal(refuse.response.status, 409);
  assert.equal(refuse.data.error, "hold_protected");
  const wait = await host("/api/host/front-desk/waitlist", post({ roomTypeId: holdRoom, checkIn: day(10), checkOut: day(12), quantity: 1, guestName: "Waiting Guest", guestPhone: "0911111111" }));
  assert.equal(wait.response.status, 201, JSON.stringify(wait.data));
  assert.equal(wait.data.entry.position, 1);
  assert.match((await host("/host/front-desk")).text, /Waiting Guest/);
  const removed = await host(`/api/host/front-desk/waitlist/${wait.data.entry.id}`, { method: "DELETE", body: "{}" });
  assert.equal(removed.response.status, 200, JSON.stringify(removed.data));
  assert.equal((await host(`/api/host/front-desk/waitlist/${wait.data.entry.id}`, { method: "DELETE", body: "{}" })).data.error, "waitlist_closed");
  console.log("PASS  4b: a hold being paid for is protected; the guest waits on the list");

  // ------------------------------------------------------------ UC-12 double-booked room
  const pay = async (bookingId) => {
    const opened = await guest(`/api/bookings/${bookingId}/pay`, post({}));
    assert.equal(opened.response.status, 200, JSON.stringify(opened.data));
    const params = Object.fromEntries(new URL(opened.data.payment.paymentUrl).searchParams);
    const done = await guest("/api/payments/mock/complete", post({ ...params, result: "success" }));
    assert.equal(done.response.status, 200, JSON.stringify(done.data));
  };
  const stay = await online(guaranteeRoom, day(0), day(2), "stay");
  assert.equal(stay.response.status, 201, JSON.stringify(stay.data));
  made.bookings.push(stay.data.booking.id);
  await pay(stay.data.booking.id);
  const stayId = stay.data.booking.id;

  assert.equal((await guest(`/api/bookings/${stayId}/incidents`, post({ type: "NOPE" }))).data.error, "invalid_type");
  const report = await guest(`/api/bookings/${stayId}/incidents`, post({ type: "DOUBLE_BOOKED", note: "Lễ tân báo hết phòng" }));
  assert.equal(report.response.status, 201, JSON.stringify(report.data));
  const incidentId = report.data.incident.id;
  assert.equal((await host(`/api/host/bookings/${stayId}/room-unavailable`, post({}))).data.incident.id, incidentId, "one case per room, whoever reports");

  const queue = await admin("/admin/incidents");
  assert.equal(queue.response.status, 200);
  assert.match(queue.text, /incident-row/);
  assert.match(queue.text, new RegExp(stay.data.booking.code));
  const alternatives = await admin(`/api/admin/incidents/${incidentId}/alternatives`);
  assert.equal(alternatives.response.status, 200, JSON.stringify(alternatives.data));
  // Rooms at the same coordinates tie on distance and price, so only the order by distance is fixed.
  const list = alternatives.data.alternatives;
  assert.ok(list.some((item) => item.roomTypeId === altRoom), "the other hotel's room is offered");
  assert.deepEqual(list.map((item) => item.distanceKm), [...list.map((item) => item.distanceKm)].sort((a, b) => a - b), "nearest first");
  const offer = await admin(`/api/admin/incidents/${incidentId}`, post({ action: "offer", roomTypeId: altRoom }));
  assert.equal(offer.response.status, 200, JSON.stringify(offer.data));
  assert.deepEqual([offer.data.result.occurrence, offer.data.result.costBearer], [1, "FUND"]);
  const offered = await guest(`/booking/confirmation?code=${stay.data.booking.code}`);
  assert.match(offered.text, /incident-offer/, "the guest sees the offered room");
  assert.equal((await host(`/api/incidents/${incidentId}/answer`, post({ accept: true }))).response.status, 403, "only the guest answers");
  const accepted = await guest(`/api/incidents/${incidentId}/answer`, post({ accept: true }));
  assert.equal(accepted.response.status, 200, JSON.stringify(accepted.data));
  assert.equal(accepted.data.result.outcome, "moved");
  assert.equal((await db.query("select hotel_id from bookings where id = $1", [stayId])).rows[0].hotel_id, hotelB);
  assert.equal((await guest(`/api/incidents/${incidentId}/answer`, post({ accept: false }))).data.error, "no_offer");
  assert.equal((await db.query("select double_booking_count from hotels where id = $1", [hotelA])).rows[0].double_booking_count, 1);
  console.log("PASS  UC-12: the guest reports, the admin offers another room, the booking moves");

  // no room found: refund plus compensation, sent through the gateway
  const later = await online(guaranteeRoom, day(20), day(21), "later");
  made.bookings.push(later.data.booking.id);
  await pay(later.data.booking.id);
  const laterReport = await host(`/api/host/bookings/${later.data.booking.id}/room-unavailable`, post({ note: "đã bán kênh khác" }));
  assert.equal(laterReport.response.status, 201, JSON.stringify(laterReport.data));
  const noRoom = await admin(`/api/admin/incidents/${laterReport.data.incident.id}`, post({ action: "no_room" }));
  assert.equal(noRoom.response.status, 200, JSON.stringify(noRoom.data));
  assert.deepEqual([noRoom.data.result.refund, noRoom.data.result.compensation, noRoom.data.result.costBearer], [110000, 11000, "PROPERTY"], "the second case at the property is charged to it");
  const refunds = (await db.query("select kind, amount, status, incident_id from refunds where booking_id = $1 order by kind", [later.data.booking.id])).rows;
  assert.deepEqual(refunds.map((r) => `${r.kind}:${r.amount}`), ["compensation:11000", "guarantee:110000"]);
  assert.ok(refunds.every((r) => r.incident_id === laterReport.data.incident.id));
  assert.equal((await db.query("select status from bookings where id = $1", [later.data.booking.id])).rows[0].status, "cancelled");
  const close = await admin(`/api/admin/incidents/${laterReport.data.incident.id}`, post({ action: "close" }));
  assert.equal(close.response.status, 200, JSON.stringify(close.data));
  assert.equal((await admin(`/api/admin/incidents/${laterReport.data.incident.id}`, post({ action: "close" }))).data.error, "incident_not_resolved");
  console.log("PASS  UC-12: no room found, the guest is refunded with compensation and the case is closed");

  // ------------------------------------------------------------ UC-09 routes
  assert.equal((await guest(`/api/bookings/${stayId}/incidents`, post({ type: "LATE_PICKUP", tripId: randomUUID() }))).data.error, "trip_not_found");
  assert.equal((await guest(`/api/bookings/${stayId}/incidents`, post({ type: "LATE_PICKUP", tripId: "x" }))).data.error, "invalid_trip");
  assert.equal((await guest(`/api/admin/incidents/${incidentId}`, post({ action: "close" }))).response.status, 403);
  console.log("PASS  transport incident routes reject unknown rides");
  console.log("\nGuarantee flow passed.");
} finally {
  try {
    const ids = made.bookings;
    if (ids.length) {
      await db.query("delete from notification_outbox where booking_id = any($1::uuid[])", [ids]);
      await db.query("delete from refunds where booking_id = any($1::uuid[])", [ids]);
      await db.query("delete from incidents where booking_id = any($1::uuid[])", [ids]);
      await db.query("delete from payments where booking_id = any($1::uuid[])", [ids]);
      await db.query("delete from bookings where id = any($1::uuid[])", [ids]);
    }
    if (made.hotels.length) {
      await db.query("delete from waitlist where room_type_id in (select id from room_types where hotel_id = any($1::uuid[]))", [made.hotels]);
      await db.query("delete from host_properties where hotel_id = any($1::uuid[])", [made.hotels]);
      await db.query("delete from hotels where id = any($1::uuid[])", [made.hotels]);
    }
    if (made.users.length) await db.query("delete from users where id = any($1::uuid[])", [made.users]);
  } catch (error) {
    console.warn("cleanup incomplete:", error.message);
  }
  await db.end().catch(() => undefined);
}
