// Car transfers through the running app (report UC-05, UC-07, UC-11): the admin sets up a
// partner and its fares, a guest books and pays a ride, the partner assigns a driver, and
// the guest sees the driver. Needs a running server and a test database. Run:
//   BASE_URL=... SMOKE_EMAIL=... SMOKE_PASSWORD=... SMARTBOOK_DEMO_ADMIN_EMAIL=...
//   SMARTBOOK_DEMO_ADMIN_PASSWORD=... DATABASE_URL=... node scripts/test-transfer-flow.mjs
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
const partnerEmail = `partner-${run}@example.invalid`;
const partnerPassword = `Partner-${run}-pw`;
const hours = (count) => new Date(Date.now() + count * 3_600_000).toISOString();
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
    headers: { "Content-Type": "application/json", Cookie: cookie, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let data = {};
  try { data = JSON.parse(text); } catch { /* an HTML page */ }
  return { response, data, text };
};

const created = { partnerId: null, bookingIds: [] };
try {
  await db.connect();
  const guest = session(await login(guestEmail, guestPassword));
  const admin = session(await login(adminEmail, adminPassword));

  // ------------------------------------------------------------ UC-11: admin sets up a partner
  const incomplete = await admin("/api/admin/partners", {
    method: "POST", body: JSON.stringify({ name: `E2E Cars ${run}`, status: "ACTIVE" }),
  });
  assert.equal(incomplete.response.status, 409, "a partner without licence and contract is refused");
  assert.equal(incomplete.data.error, "partner_incomplete");
  const guestTry = await guest("/api/admin/partners", { method: "POST", body: JSON.stringify({ name: "x" }) });
  assert.equal(guestTry.response.status, 403, "only the admin manages partners");
  const made = await admin("/api/admin/partners", {
    method: "POST",
    body: JSON.stringify({ name: `E2E Cars ${run}`, licenceNo: `E2E-LIC-${run}`, contractNo: `E2E-CT-${run}`, slaResponseMinutes: 45, status: "ACTIVE" }),
  });
  assert.equal(made.response.status, 201, JSON.stringify(made.data));
  created.partnerId = made.data.partner.id;
  console.log("PASS  admin creates a transport partner; missing documents are refused");

  const hotel = (await db.query(
    "select id, slug, destination_id from hotels where status = 'live' order by slug limit 1",
  )).rows[0];
  assert.ok(hotel, "no live hotel");
  const fareBody = (over) => JSON.stringify({
    partnerId: created.partnerId, destinationId: hotel.destination_id, direction: "to_property",
    origin: `Ga E2E ${run}`, destination: "Khu vực thử nghiệm", vehicleType: "Xe 4 chỗ", capacity: 3, luggageLimit: 3, price: 111000, ...over,
  });
  const fare = await admin("/api/admin/route-fares", { method: "POST", body: fareBody() });
  assert.equal(fare.response.status, 201, JSON.stringify(fare.data));
  const dupe = await admin("/api/admin/route-fares", { method: "POST", body: fareBody() });
  assert.equal(dupe.response.status, 409);
  assert.equal(dupe.data.error, "duplicate_route");
  const bad = await admin("/api/admin/route-fares", { method: "POST", body: fareBody({ vehicleType: "Xe 7 chỗ", price: 5 }) });
  assert.equal(bad.response.status, 400);
  const bigFare = await admin("/api/admin/route-fares", {
    method: "POST", body: fareBody({ vehicleType: "Xe 7 chỗ", capacity: 6, luggageLimit: 5, price: 222000 }),
  });
  assert.equal(bigFare.response.status, 201);
  console.log("PASS  admin sets routes and fixed prices; duplicates and bad prices are refused");

  const adminPage = await admin("/admin/transport");
  assert.equal(adminPage.response.status, 200);
  assert.match(adminPage.text, new RegExp(`E2E Cars ${run}`));
  assert.match(adminPage.text, /partner-table/);

  // ------------------------------------------------------------ UC-05: guest books a ride
  const quote = await guest(`/api/transfers/options?hotelId=${hotel.id}&passengers=2&luggage=2`);
  assert.equal(quote.response.status, 200);
  const sedan = quote.data.options.find((option) => option.routeFareId === fare.data.fare.id);
  assert.ok(sedan, "the new fare is offered");
  assert.equal(sedan.price, 111000, "the cheapest partner's fixed price");
  const noFit = await guest(`/api/transfers/options?hotelId=${hotel.id}&passengers=16&luggage=2`);
  assert.equal(noFit.data.options.every((option) => option.capacity >= 16), true);
  const badQuote = await guest(`/api/transfers/options?hotelId=${hotel.id}&passengers=0`);
  assert.equal(badQuote.response.status, 400);

  const rideBody = (over = {}) => JSON.stringify({
    hotelId: hotel.id, guestName: "Transfer Tester", guestEmail,
    rides: [{ routeFareId: fare.data.fare.id, pickupTime: hours(80), passengers: 2, luggage: 2, ...over }],
  });
  const tooSoon = await guest("/api/bookings", {
    method: "POST", headers: { "Idempotency-Key": `transfer-${run}-soon` },
    body: rideBody({ pickupTime: hours(1) }),
  });
  assert.equal(tooSoon.response.status, 400);
  assert.equal(tooSoon.data.error, "pickup_too_soon");
  const tooBig = await guest("/api/bookings", {
    method: "POST", headers: { "Idempotency-Key": `transfer-${run}-big` },
    body: rideBody({ passengers: 5 }),
  });
  assert.equal(tooBig.response.status, 409);
  assert.equal(tooBig.data.error, "no_vehicle_fits");

  const first = await guest("/api/bookings", {
    method: "POST", headers: { "Idempotency-Key": `transfer-${run}-a` }, body: rideBody(),
  });
  assert.equal(first.response.status, 201, JSON.stringify(first.data));
  assert.equal(first.data.booking.total, 111000);
  assert.equal(first.data.booking.rides.length, 1);
  assert.equal(first.data.booking.items.length, 0, "a transfer-only booking has no room");
  created.bookingIds.push(first.data.booking.id);
  const retry = await guest("/api/bookings", {
    method: "POST", headers: { "Idempotency-Key": `transfer-${run}-a` }, body: rideBody(),
  });
  assert.equal(retry.response.status, 200);
  assert.equal(retry.data.booking.id, first.data.booking.id);

  const pay = async (bookingId) => {
    const opened = await guest(`/api/bookings/${bookingId}/pay`, { method: "POST", body: "{}" });
    assert.equal(opened.response.status, 200, JSON.stringify(opened.data));
    const params = Object.fromEntries(new URL(opened.data.payment.paymentUrl).searchParams);
    const done = await guest("/api/payments/mock/complete", { method: "POST", body: JSON.stringify({ ...params, result: "success" }) });
    assert.equal(done.response.status, 200, JSON.stringify(done.data));
    return done.data.result;
  };
  assert.equal((await pay(first.data.booking.id)).outcome, "confirmed");
  const tripRow = (await db.query(
    `select t.id, t.status, t.partner_id, t.response_deadline from trips t
     join booking_items i on i.id = t.item_id where i.booking_id = $1`, [first.data.booking.id])).rows[0];
  assert.equal(tripRow.status, "REQUESTED", "paying sends the trip request");
  assert.equal(tripRow.partner_id, created.partnerId);
  assert.ok(Math.abs(new Date(tripRow.response_deadline).getTime() - Date.now() - 45 * 60_000) < 120_000, "deadline uses the partner's SLA");
  console.log("PASS  a guest books and pays a transfer; the partner receives a trip request");

  // ------------------------------------------------------------ UC-07: the partner assigns
  const userId = (await db.query(
    "insert into users (email, full_name, role, password_hash) values ($1, 'E2E Partner', 'customer', $2) returning id",
    [partnerEmail, await hashPassword(partnerPassword)])).rows[0].id;
  const attach = await admin(`/api/admin/partners/${created.partnerId}/accounts`, {
    method: "POST", body: JSON.stringify({ email: partnerEmail }),
  });
  assert.equal(attach.response.status, 201, JSON.stringify(attach.data));
  assert.equal((await db.query("select role from users where id = $1", [userId])).rows[0].role, "partner");

  const anonymous = await fetch(`${BASE}/partner`, { redirect: "manual" });
  assert.ok([302, 303, 307, 308].includes(anonymous.status), "the partner portal needs a login");
  const guestPortal = await guest("/partner");
  assert.ok([302, 303, 307, 308].includes(guestPortal.response.status), "a guest is sent away from the partner portal");
  const guestAction = await guest(`/api/partner/trips/${tripRow.id}`, { method: "POST", body: JSON.stringify({ action: "decline" }) });
  assert.equal(guestAction.response.status, 403);

  const partner = session(await login(partnerEmail, partnerPassword));
  const adminDenied = await partner("/admin");
  assert.ok([302, 303, 307, 308].includes(adminDenied.response.status), "a partner cannot open the admin area");

  const vehicle = await partner("/api/partner/vehicles", { method: "POST", body: JSON.stringify({ plateNumber: `E2E-${run % 100000}`, vehicleType: "Xe 4 chỗ", capacity: 4 }) });
  assert.equal(vehicle.response.status, 201, JSON.stringify(vehicle.data));
  const spare = await partner("/api/partner/vehicles", { method: "POST", body: JSON.stringify({ plateNumber: `E2F-${run % 100000}`, vehicleType: "Xe 4 chỗ", capacity: 4 }) });
  const driver = await partner("/api/partner/drivers", { method: "POST", body: JSON.stringify({ name: "Nguyễn E2E", phone: "0900000001" }) });
  const driver2 = await partner("/api/partner/drivers", { method: "POST", body: JSON.stringify({ name: "Trần E2E", phone: "0900000002" }) });
  assert.equal(driver.response.status, 201);
  const dupPlate = await partner("/api/partner/vehicles", { method: "POST", body: JSON.stringify({ plateNumber: `E2E-${run % 100000}`, vehicleType: "Xe 4 chỗ", capacity: 4 }) });
  assert.equal(dupPlate.response.status, 409);

  const portal = await partner("/partner");
  assert.equal(portal.response.status, 200);
  assert.match(portal.text, /trip-card/);
  assert.match(portal.text, new RegExp(first.data.booking.code));
  const fleetPage = await partner("/partner/fleet");
  assert.equal(fleetPage.response.status, 200);
  assert.match(fleetPage.text, new RegExp(`E2E-${run % 100000}`));

  const assign = (vehicleId, driverId, tripId = tripRow.id) => partner(`/api/partner/trips/${tripId}`, {
    method: "POST", body: JSON.stringify({ action: "assign", vehicleId, driverId }),
  });
  const otherPartnerVehicle = (await db.query("select id from vehicles where partner_id <> $1 limit 1", [created.partnerId])).rows[0];
  if (otherPartnerVehicle) {
    const foreign = await assign(otherPartnerVehicle.id, driver.data.driver.id);
    assert.equal(foreign.response.status, 404, "a partner cannot use another partner's vehicle");
  }
  const assigned = await assign(vehicle.data.vehicle.id, driver.data.driver.id);
  assert.equal(assigned.response.status, 200, JSON.stringify(assigned.data));
  assert.equal(assigned.data.trip.status, "ASSIGNED");

  // a second guest booking at the same time cannot reuse the vehicle or the driver
  const second = await guest("/api/bookings", {
    method: "POST", headers: { "Idempotency-Key": `transfer-${run}-b` }, body: rideBody({ pickupTime: hours(80.5) }),
  });
  assert.equal(second.response.status, 201, JSON.stringify(second.data));
  created.bookingIds.push(second.data.booking.id);
  await pay(second.data.booking.id);
  const secondTrip = (await db.query(
    "select t.id from trips t join booking_items i on i.id = t.item_id where i.booking_id = $1", [second.data.booking.id])).rows[0];
  const busyVehicle = await assign(vehicle.data.vehicle.id, driver2.data.driver.id, secondTrip.id);
  assert.equal(busyVehicle.response.status, 409);
  assert.equal(busyVehicle.data.error, "vehicle_busy");
  const busyDriver = await assign(spare.data.vehicle.id, driver.data.driver.id, secondTrip.id);
  assert.equal(busyDriver.response.status, 409);
  assert.equal(busyDriver.data.error, "driver_busy");
  const fine = await assign(spare.data.vehicle.id, driver2.data.driver.id, secondTrip.id);
  assert.equal(fine.response.status, 200, "another vehicle and driver are accepted");
  const racing = await guest("/api/bookings", {
    method: "POST", headers: { "Idempotency-Key": `transfer-${run}-c` }, body: rideBody({ pickupTime: hours(81) }),
  });
  created.bookingIds.push(racing.data.booking.id);
  await pay(racing.data.booking.id);
  const racingTrip = (await db.query(
    "select t.id from trips t join booking_items i on i.id = t.item_id where i.booking_id = $1", [racing.data.booking.id])).rows[0];
  const [r1, r2] = await Promise.all([
    assign(vehicle.data.vehicle.id, driver2.data.driver.id, racingTrip.id),
    assign(vehicle.data.vehicle.id, driver2.data.driver.id, racingTrip.id),
  ]);
  assert.deepEqual([r1.response.status, r2.response.status], [409, 409], "the vehicle is busy with the first trip");
  assert.equal(r1.data.error, "vehicle_busy");
  console.log("PASS  the partner assigns a driver; overlapping trips are refused");

  const confirmation = await guest(`/booking/confirmation?code=${first.data.booking.code}`);
  assert.equal(confirmation.response.status, 200);
  assert.match(confirmation.text, /ride-driver/, "the guest sees the driver");
  assert.match(confirmation.text, new RegExp(`E2E-${run % 100000}`));
  assert.match(confirmation.text, /Nguyễn E2E/);
  const sent = await db.query(
    "select payload from notification_outbox where booking_id = $1 and template = 'driver_details'", [first.data.booking.id]);
  assert.equal(sent.rows.length >= 1, true, "the driver details are queued for the guest");
  console.log("PASS  the guest sees the driver and receives the driver details");

  // ------------------------------------------------------------ cancel
  const cancel = await guest(`/api/bookings/${second.data.booking.id}/cancel`, { method: "POST", body: "{}" });
  assert.equal(cancel.response.status, 200, JSON.stringify(cancel.data));
  assert.equal(cancel.data.booking.refundTotal, 111000, "pickup more than 48 hours away: full refund");
  assert.equal((await db.query("select status from trips where id = $1", [secondTrip.id])).rows[0].status, "CANCELLED");
  console.log("PASS  cancelling a ride cancels its trip and refunds the guest");

  // ------------------------------------------------------------ partner leaves
  const end = await admin(`/api/admin/partners/${created.partnerId}`, { method: "PATCH", body: JSON.stringify({ status: "TERMINATED" }) });
  assert.equal(end.response.status, 200, JSON.stringify(end.data));
  const after = await guest(`/api/transfers/options?hotelId=${hotel.id}&passengers=2&luggage=2`);
  assert.equal(after.data.options.some((option) => option.routeFareId === fare.data.fare.id), false, "a terminated partner receives no new trips");
  const reopen = await admin(`/api/admin/partners/${created.partnerId}`, { method: "PATCH", body: JSON.stringify({ status: "ACTIVE" }) });
  assert.equal(reopen.response.status, 409);
  console.log("PASS  ending a partnership removes its routes from booking");

  console.log("\nTransfer flow suite passed.");
} catch (error) {
  console.error(`\nFAILED: ${error.message}`);
  if (error.stack) console.error(error.stack.split("\n").slice(1, 4).join("\n"));
  process.exitCode = 1;
} finally {
  try {
    if (created.partnerId) {
      const ids = created.bookingIds.length ? created.bookingIds : [null];
      await db.query("delete from refunds where booking_id = any($1::uuid[])", [ids]);
      await db.query("delete from payments where booking_id = any($1::uuid[])", [ids]);
      await db.query("delete from bookings where id = any($1::uuid[])", [ids]);
      await db.query("delete from bookings where id in (select i.booking_id from booking_items i join route_fares f on f.id = i.route_fare_id where f.partner_id = $1)", [created.partnerId]);
      await db.query("delete from users where email = $1", [partnerEmail]);
      await db.query("delete from partners where id = $1", [created.partnerId]);
    }
  } catch (error) {
    console.error("cleanup failed:", error.message);
  }
  await db.end().catch(() => {});
}
