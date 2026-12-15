// Guarantee flows (report UC-09 transport incidents and UC-12 double-booked rooms):
// who can report, what the policy refunds and who pays, replacement cars and rooms, the
// violation count of a partner and the double-booking count of a property. Disposable
// PostgreSQL (PGlite) with the real migrations; no network. Run:
//   node scripts/test-incidents.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { createLoader } from "./lib/load-ts.mjs";

const MIN = 60_000;
const HOUR = 3_600_000;
const plain = (value) => JSON.parse(JSON.stringify(value));
const inHours = (hours) => new Date(Date.now() + hours * HOUR).toISOString();
const day = (offset) => new Date(Date.now() + 7 * HOUR + offset * 86_400_000).toISOString().slice(0, 10);

const migrations = new URL("../supabase/migrations/", import.meta.url);
const files = readdirSync(migrations).filter((name) => /^\d+.*\.sql$/.test(name)).sort();

let redisStoreClose = async () => {};
const pg = new PGlite();
try {
  await pg.exec("create role anon nologin; create role authenticated nologin;");
  for (const file of files) await pg.exec(readFileSync(new URL(file, migrations), "utf8"));

  const secret = "test-secret";
  const base = createLoader();
  // With REDIS_URL set the holds live in real Redis, as in production.
  const { createMemoryHoldStore } = base.load("src/lib/holds/memory.ts");
  const redisStore = process.env.REDIS_URL ? base.load("src/lib/holds/redis.ts").createRedisHoldStore(process.env.REDIS_URL) : null;
  const store = redisStore ?? createMemoryHoldStore();
  console.log(`Hold store: ${redisStore ? "redis" : "memory"}`);
  if (redisStore) redisStoreClose = () => redisStore.close();
  const { createMockGateway, mockToken } = base.load("src/lib/payments/mock.ts");
  const gateway = createMockGateway({ secret, pageUrl: "https://example.test/payment/mock" });
  const holdTypes = base.load("src/lib/holds/types.ts");
  const holds = { ...holdTypes, getHoldStore: () => store };
  const db = { dbQuery: async (sql, args) => (await pg.query(sql, args)).rows, withTransaction: (fn) => pg.transaction(fn) };
  const overrides = {
    "./db": db, "../db": db, "./holds": holds, "../holds": holds,
    "./index": { getGateway: () => gateway, mockSecret: () => secret },
  };
  const { load } = createLoader({ overrides });
  const booking = load("src/lib/booking.ts");
  const payments = load("src/lib/payments/service.ts");
  const trips = load("src/lib/transport/trips.ts");
  const admin = load("src/lib/transport/admin.ts");
  const transportGuarantee = load("src/lib/guarantee/transport.ts");
  const roomsGuarantee = load("src/lib/guarantee/rooms.ts");
  const policy = load("src/lib/guarantee/policy.ts");

  const q = async (sql, args) => (await pg.query(sql, args)).rows;
  const one = async (sql, args) => (await q(sql, args))[0];

  // ---------------------------------------------------------------- policy numbers
  assert.equal(policy.partnerPenalty("LATE_PICKUP", 200000), 40000);
  assert.equal(policy.partnerPenalty("GUEST_NO_SHOW", 200000), 0, "a guest who does not show costs the partner nothing");
  assert.equal(policy.compensationFor(300000), 30000);
  assert.equal(policy.doubleBookingBearer(1), "FUND", "UC-12: the first double-booking is paid by the fund");
  assert.equal(policy.doubleBookingBearer(2), "PROPERTY");
  assert.equal(policy.doubleBookingBearer(5), "PROPERTY");
  const t0 = new Date("2030-01-01T10:00:00Z");
  assert.equal(policy.minutesLate({ pickupTime: t0, landingTime: null, arrivedAt: new Date(t0.getTime() + 20 * MIN) }), 20);
  assert.equal(
    policy.minutesLate({ pickupTime: t0, landingTime: new Date(t0.getTime() - 30 * MIN), arrivedAt: new Date(t0.getTime() + 20 * MIN) }),
    50, "an airport pickup is counted from the landing time",
  );
  assert.equal(policy.freeWaitEndsAt({ pickupTime: t0, landingTime: null }), t0.getTime() + 15 * MIN);
  assert.equal(policy.freeWaitEndsAt({ pickupTime: t0, landingTime: new Date(t0.getTime() - 30 * MIN) }), t0.getTime() + 30 * MIN);
  console.log("PASS  guarantee policy numbers");

  // ---------------------------------------------------------------- fixtures
  await pg.exec("insert into destinations (slug, name, region, lat, lng) values ('dn', 'Đà Nẵng', 'R', 1, 1), ('hn', 'Hà Nội', 'R', 1, 1);");
  const dnId = (await one("select id from destinations where slug = 'dn'")).id;
  const hnId = (await one("select id from destinations where slug = 'hn'")).id;
  const user = async (name, role = "customer") => (await one(
    "insert into users (email, full_name, role) values ($1, $2, $3) returning id", [`${name}@example.invalid`, name, role])).id;
  const [guest, other, root, hostX, hostY] = [await user("guest"), await user("other"), await user("root", "admin"), await user("host-x", "host"), await user("host-y", "host")];
  const mkHotel = async (slug, destination, stars = 3, lat = 1, lng = 1) => (await one(
    `insert into hotels (slug, name, destination_id, type, stars, rating, address, lat, lng, description, price_from, original_price_from)
     values ($1, $1, $2, 'hotel', $3, 8, 'x', $4, $5, 'x', 100, 100) returning id`, [slug, destination, stars, lat, lng])).id;
  const mkRoom = async (hotelId, price, left = 1, guests = 2) => (await one(
    `insert into room_types (hotel_id, name, size_m2, bed, price, original_price, rooms_left, max_guests, tax_rate, refundable)
     values ($1, 'Room', 20, 'Double', $2, $2, $3, $4, 0.1, true) returning id`, [hotelId, price, left, guests])).id;

  const hotelX = await mkHotel("hotel-x", dnId, 3);
  const hotelY = await mkHotel("hotel-y", dnId, 4, 1.01, 1.01); // nearby and better
  const hotelFar = await mkHotel("hotel-far", dnId, 3, 1.5, 1.5); // also fine but further away
  const hotelLow = await mkHotel("hotel-low", dnId, 2); // fewer stars: never offered
  const hotelOther = await mkHotel("hotel-other", hnId, 5); // another destination: never offered
  const roomX = await mkRoom(hotelX, 100000, 1);
  const roomY = await mkRoom(hotelY, 150000, 1);
  const roomFar = await mkRoom(hotelFar, 90000, 1);
  await mkRoom(hotelLow, 50000, 3);
  await mkRoom(hotelOther, 100000, 3);
  await q("insert into host_properties (host_id, hotel_id, name, type, address, city, status) values ($1, $2, 'X', 'hotel', 'a', 'b', 'live'), ($3, $4, 'Y', 'hotel', 'a', 'b', 'live')",
    [hostX, hotelX, hostY, hotelY]);

  const guestDetails = { name: "G", email: "g@example.invalid", phone: null, requests: null, arrivalTime: null };
  const notify = (payment, result = "success") => payments.handlePaymentNotification(gateway.verifyNotification({
    ref: payment.txnRef, amount: String(payment.amount), token: mockToken(secret, payment.txnRef, payment.amount), result,
  }));
  const pay = async (row, userId = guest) => notify(await payments.createPaymentSession({ bookingId: row.id, userId, ip: "1.2.3.4" }));
  const status = async (id) => (await one("select status from bookings where id = $1", [id])).status;

  // ================================================================ UC-09 transport
  const partnerA = await admin.createPartner(root, { name: "Cars A", licenceNo: "LIC-A", contractNo: "CT-A", slaResponseMinutes: 30, status: "ACTIVE" });
  const partnerB = await admin.createPartner(root, { name: "Cars B", licenceNo: "LIC-B", contractNo: "CT-B", slaResponseMinutes: 30, status: "ACTIVE" });
  const fare = (partnerId, over = {}) => admin.createFare(root, {
    partnerId, destinationId: dnId, direction: "to_property", origin: "Sân bay", destination: "Khu vực Đà Nẵng",
    vehicleType: "Xe 4 chỗ", capacity: 3, luggageLimit: 3, price: 200000, ...over,
  });
  const sedanA = await fare(partnerA.id);
  const sedanB = await fare(partnerB.id, { price: 220000 }); // dearer: the fund pays the difference
  const suvA = await fare(partnerA.id, { vehicleType: "Xe 7 chỗ", capacity: 6, luggageLimit: 5, price: 300000 });
  const partnerUser = await user("partner-a", "partner");
  await q("update users set partner_id = $2 where id = $1", [partnerUser, partnerA.id]);
  const partnerUserB = await user("partner-b", "partner");
  await q("update users set partner_id = $2 where id = $1", [partnerUserB, partnerB.id]);
  const carA = (await admin.addVehicle(partnerA.id, { plateNumber: "43A-111.11", vehicleType: "Xe 4 chỗ", capacity: 4 })).id;
  const driverA = (await admin.addDriver(partnerA.id, { name: "An", phone: "0901000001" })).id;
  const who = { partnerId: partnerA.id, actorId: partnerUser };

  const ride = (fareId, over = {}) => ({ routeFareId: fareId, pickupTime: inHours(72), passengers: 2, luggage: 1, landingTime: null, ...over });
  const bookRide = async (fareId, over = {}) => {
    const created = (await booking.createHeldBooking({
      userId: guest, hotelId: hotelX, rooms: [], rides: [ride(fareId, over)], checkIn: day(60), checkOut: day(62), guests: 2, guest: guestDetails, idempotencyKey: null,
    })).row;
    await pay(created);
    const item = await one("select id, pickup_time from booking_items where booking_id = $1", [created.id]);
    const trip = await one("select id, pickup_time from trips where item_id = $1", [item.id]);
    return { row: created, itemId: item.id, tripId: trip.id, pickup: new Date(item.pickup_time).getTime() };
  };
  const assign = (tripId) => trips.assignTrip({ tripId, ...who, vehicleId: carA, driverId: driverA });
  const incidentOf = async (tripId) => one("select * from incidents where trip_id = $1 order by created_at desc limit 1", [tripId]);
  const asGuest = { id: guest, role: "customer" };
  const asPartner = { id: partnerUser, role: "partner", partnerId: partnerA.id };
  const resolve = (incidentId, over = {}) => transportGuarantee.resolveTransportIncident({ incidentId, adminId: root, action: "confirm", ...over });

  // ---- who may report what
  const r1 = await bookRide(sedanA.id);
  await assign(r1.tripId);
  await assert.rejects(transportGuarantee.reportTransportIncident({ tripId: r1.tripId, type: "LATE_PICKUP", actor: asGuest }), { code: "too_early" }, "late or missing cars are reported after the pickup time");
  await assert.rejects(transportGuarantee.reportTransportIncident({ tripId: r1.tripId, type: "DRIVER_NO_SHOW", actor: { id: other, role: "customer" }, now: r1.pickup + 20 * MIN }), { code: "trip_not_found" }, "another guest cannot report the ride");
  await assert.rejects(transportGuarantee.reportTransportIncident({ tripId: r1.tripId, type: "GUEST_NO_SHOW", actor: asGuest, now: r1.pickup + 20 * MIN }), { code: "type_not_allowed" }, "only the partner reports an absent guest");
  await assert.rejects(transportGuarantee.reportTransportIncident({ tripId: r1.tripId, type: "DRIVER_NO_SHOW", actor: asPartner, now: r1.pickup + 20 * MIN }), { code: "type_not_allowed" }, "a partner reports only an absent guest");
  await assert.rejects(transportGuarantee.reportTransportIncident({ tripId: r1.tripId, type: "GUEST_NO_SHOW", actor: { id: other, role: "partner", partnerId: partnerB.id } }), { code: "trip_not_found" }, "another partner cannot report it");
  await assert.rejects(transportGuarantee.reportTransportIncident({ tripId: r1.tripId, type: "LATE_PICKUP", actor: asGuest, bookingId: (await bookRide(sedanA.id)).row.id, now: r1.pickup + 20 * MIN }), { code: "trip_not_found" }, "the ride must belong to the booking in the request");
  console.log("PASS  guests and partners can only report what the policy lets them");

  // ---- LATE_PICKUP: > 15 minutes late, refund 50%, partner penalty
  await q("update trips set arrived_at = $2 where id = $1", [r1.tripId, new Date(r1.pickup + 10 * MIN)]);
  const late1 = await transportGuarantee.reportTransportIncident({ tripId: r1.tripId, type: "LATE_PICKUP", actor: asGuest, now: r1.pickup + 20 * MIN });
  assert.equal(late1.created, true);
  assert.equal((await transportGuarantee.reportTransportIncident({ tripId: r1.tripId, type: "LATE_PICKUP", actor: asGuest, now: r1.pickup + 20 * MIN })).id, late1.id, "reporting twice keeps one open case");
  await assert.rejects(resolve(late1.id), { code: "not_late_enough" }, "10 minutes late is within the allowance");
  assert.equal((await one("select status from incidents where id = $1", [late1.id])).status, "OPEN");
  await q("update trips set arrived_at = $2 where id = $1", [r1.tripId, new Date(r1.pickup + 20 * MIN)]);
  const lateDone = await resolve(late1.id);
  assert.equal(lateDone.outcome, "partial_refund");
  assert.equal(lateDone.refund, 100000, "50% of the ride price");
  assert.equal(lateDone.penalty, 40000);
  const lateRow = await one("select * from incidents where id = $1", [late1.id]);
  assert.deepEqual([lateRow.status, lateRow.cost_bearer, lateRow.refund_amount, lateRow.penalty], ["RESOLVED", "PARTNER", 100000, 40000]);
  const lateRefund = await one("select kind, amount, incident_id from refunds where booking_id = $1", [r1.row.id]);
  assert.deepEqual([lateRefund.kind, lateRefund.amount, lateRefund.incident_id], ["guarantee", 100000, late1.id]);
  assert.equal((await one("select violation_count from partners where id = $1", [partnerA.id])).violation_count, 1);
  assert.ok(await one("select 1 from notification_outbox where booking_id = $1 and template = 'incident_resolved'", [r1.row.id]), "the guest is told");
  assert.ok(await one("select 1 from notification_outbox where template = 'partner_penalty' and recipient = 'partner-a@example.invalid'"), "the partner is told about the penalty");
  await assert.rejects(resolve(late1.id), { code: "incident_not_open" }, "a resolved incident is not resolved twice");
  await payments.settleRefunds(plain(lateDone.refundIds));
  assert.equal((await one("select status from refunds where booking_id = $1", [r1.row.id])).status, "SUCCESS");
  assert.equal((await transportGuarantee.closeResolvedIncident(late1.id, root)).status, "CLOSED");
  await assert.rejects(transportGuarantee.closeResolvedIncident(late1.id, root), { code: "incident_not_resolved" });
  assert.equal(await status(r1.row.id), "confirmed", "the ride is still served after a late refund");
  console.log("PASS  late pickup: refund 50%, partner penalised, closed within the flow");

  // ---- airport pickups are counted from the landing time
  const air = await bookRide(sedanA.id, { pickupTime: inHours(90), landingTime: inHours(89) });
  await assign(air.tripId);
  const airPickup = air.pickup;
  const landing = airPickup - HOUR;
  await q("update trips set arrived_at = $2 where id = $1", [air.tripId, new Date(landing + 10 * MIN)]);
  const airReport = await transportGuarantee.reportTransportIncident({ tripId: air.tripId, type: "LATE_PICKUP", actor: asGuest, now: airPickup + MIN });
  await assert.rejects(resolve(airReport.id), { code: "not_late_enough" }, "arriving 10 minutes after landing is not late");
  await transportGuarantee.resolveTransportIncident({ incidentId: airReport.id, adminId: root, action: "reject", reason: "Xe đến đúng giờ" });
  const airRow = await one("select status, resolution from incidents where id = $1", [airReport.id]);
  assert.equal(airRow.status, "CLOSED");
  assert.match(airRow.resolution, /Xe đến đúng giờ/);
  assert.equal((await q("select 1 from refunds where booking_id = $1", [air.row.id])).length, 0, "a rejected report refunds nothing");
  await assert.rejects(transportGuarantee.resolveTransportIncident({ incidentId: airReport.id, adminId: root, action: "reject", reason: "again" }), { code: "incident_not_open" });
  const noReason = await transportGuarantee.reportTransportIncident({ tripId: air.tripId, type: "DRIVER_NO_SHOW", actor: asGuest, now: airPickup + 20 * MIN });
  await assert.rejects(transportGuarantee.resolveTransportIncident({ incidentId: noReason.id, adminId: root, action: "reject", reason: " " }), { code: "reason_required" }, "UC-09 3a: a rejection has a reason");
  console.log("PASS  an admin can reject a report; airport pickups are counted from landing");

  // ---- DRIVER_NO_SHOW: full refund + taxi up to 500,000
  await assert.rejects(resolve(noReason.id, { taxiReimbursement: 500001 }), { code: "invalid_taxi_amount" });
  await assert.rejects(resolve(noReason.id, { taxiReimbursement: -1 }), { code: "invalid_taxi_amount" });
  const noShow = await resolve(noReason.id, { taxiReimbursement: 350000 });
  assert.equal(noShow.outcome, "refund_with_taxi");
  assert.deepEqual([noShow.refund, noShow.compensation], [200000, 350000]);
  const noShowRows = await q("select kind, amount from refunds where booking_id = $1 order by kind", [air.row.id]);
  assert.deepEqual(noShowRows.map((r) => `${r.kind}:${r.amount}`), ["compensation:350000", "guarantee:200000"], "the taxi is paid next to the refund");
  assert.equal((await one("select status from trips where id = $1", [air.tripId])).status, "CANCELLED");
  assert.equal((await one("select status from booking_items where id = $1", [air.itemId])).status, "CANCELLED");
  assert.equal(await status(air.row.id), "cancelled", "a booking with nothing left is cancelled");
  assert.equal((await one("select violation_count from partners where id = $1", [partnerA.id])).violation_count, 2);
  await payments.settleRefunds(plain(noShow.refundIds));
  assert.deepEqual((await q("select status from refunds where booking_id = $1", [air.row.id])).map((r) => r.status), ["SUCCESS", "SUCCESS"]);
  console.log("PASS  driver no-show: full refund plus a taxi up to the cap");

  // ---- CAR_UNAVAILABLE with a replacement from another partner
  const cu1 = await bookRide(sedanA.id);
  const declined = await trips.declineTrip({ tripId: cu1.tripId, ...who, reason: "no car" });
  assert.ok(declined.incidentId, "UC-07 3a: declining raises a guarantee case");
  assert.equal((await incidentOf(cu1.tripId)).type, "CAR_UNAVAILABLE");
  const replaced = await resolve(declined.incidentId);
  assert.equal(replaced.outcome, "replacement");
  const afterReplace = await one("select partner_id, status, vehicle_id from trips where id = $1", [cu1.tripId]);
  assert.deepEqual([afterReplace.partner_id, afterReplace.status, afterReplace.vehicle_id], [partnerB.id, "REQUESTED", null]);
  const replaceItem = await one("select route_fare_id, line_total, refund_total, status from booking_items where id = $1", [cu1.itemId]);
  assert.deepEqual([replaceItem.route_fare_id, replaceItem.line_total, replaceItem.refund_total, replaceItem.status], [sedanB.id, 200000, 0, "CONFIRMED"], "the guest keeps the price they paid");
  const replaceIncident = await one("select cost_bearer, cost_amount, penalty, refund_amount from incidents where id = $1", [declined.incidentId]);
  assert.deepEqual([replaceIncident.cost_bearer, replaceIncident.cost_amount, replaceIncident.refund_amount], ["FUND", 20000, 0], "the fund covers the dearer fare");
  assert.equal((await q("select 1 from refunds where booking_id = $1", [cu1.row.id])).length, 0, "no refund when a car is found");
  assert.ok(await one("select 1 from notification_outbox where template = 'trip_requested' and recipient = 'partner-b@example.invalid'"), "the replacement partner is asked");
  assert.equal((await one("select violation_count from partners where id = $1", [partnerA.id])).violation_count, 3);
  assert.equal(replaced.partnerAtLimit, true, "UC-09 5a: at 3 violations the partner is referred for contract action");
  assert.equal((await one("select status from partners where id = $1", [partnerA.id])).status, "ACTIVE", "termination stays a manual decision (UC-11)");
  // the replacement partner works the trip normally
  const whoB = { partnerId: partnerB.id, actorId: partnerUserB };
  const carB = (await admin.addVehicle(partnerB.id, { plateNumber: "43C-333.33", vehicleType: "Xe 4 chỗ", capacity: 4 })).id;
  const driverB = (await admin.addDriver(partnerB.id, { name: "Cuong", phone: "0902000001" })).id;
  assert.equal((await trips.assignTrip({ tripId: cu1.tripId, ...whoB, vehicleId: carB, driverId: driverB })).status, "ASSIGNED");
  console.log("PASS  car unavailable: replaced by another partner at the same price, fund pays the difference");

  // ---- CAR_UNAVAILABLE without a replacement: refund + compensation
  const cu2 = await bookRide(suvA.id, { passengers: 5 });
  const declined2 = await trips.declineTrip({ tripId: cu2.tripId, ...who, reason: null });
  const cu2Done = await resolve(declined2.incidentId);
  assert.equal(cu2Done.outcome, "refund_with_compensation");
  assert.deepEqual([cu2Done.refund, cu2Done.compensation], [300000, 30000]);
  assert.equal(await status(cu2.row.id), "cancelled");
  assert.equal((await one("select status from trips where id = $1", [cu2.tripId])).status, "CANCELLED");
  assert.deepEqual((await q("select kind, amount from refunds where booking_id = $1 order by kind", [cu2.row.id])).map((r) => `${r.kind}:${r.amount}`), ["compensation:30000", "guarantee:300000"]);
  assert.equal((await one("select violation_count from partners where id = $1", [partnerA.id])).violation_count, 4);
  console.log("PASS  car unavailable and nobody can take it: full refund plus compensation");

  // ---- the system raises a case when a partner stays silent
  const silent = await bookRide(sedanB.id);
  await q("update trips set response_deadline = now() - interval '1 minute' where id = $1", [silent.tripId]);
  await trips.sweepTripDeadlines();
  const silentIncident = await incidentOf(silent.tripId);
  assert.deepEqual([silentIncident.type, silentIncident.status, silentIncident.reported_by], ["CAR_UNAVAILABLE", "OPEN", null]);
  assert.ok(new Date(silentIncident.due_at).getTime() - Date.now() > 23 * HOUR, "incidents are due within 24 hours");
  console.log("PASS  an unanswered trip request opens an incident for the admin");

  // ---- GUEST_NO_SHOW: free wait, ride counts as done, no refund, no violation
  const gns = await bookRide(sedanA.id, { pickupTime: inHours(110) });
  await assign(gns.tripId);
  const gnsReport = await transportGuarantee.reportTransportIncident({ tripId: gns.tripId, type: "GUEST_NO_SHOW", actor: asPartner, note: "no one at the gate" });
  await assert.rejects(resolve(gnsReport.id, { now: gns.pickup + 10 * MIN }), { code: "free_wait_not_elapsed" }, "the guest may wait 15 minutes for free");
  const violationsBefore = (await one("select violation_count from partners where id = $1", [partnerA.id])).violation_count;
  const gnsDone = await resolve(gnsReport.id, { now: gns.pickup + 16 * MIN });
  assert.equal(gnsDone.outcome, "completed_without_refund");
  assert.deepEqual([gnsDone.refund, gnsDone.compensation, gnsDone.penalty], [0, 0, 0]);
  assert.equal((await one("select status from booking_items where id = $1", [gns.itemId])).status, "COMPLETED", "the ride counts as done");
  assert.equal(await status(gns.row.id), "completed");
  assert.equal((await q("select 1 from refunds where booking_id = $1", [gns.row.id])).length, 0);
  assert.equal((await one("select violation_count from partners where id = $1", [partnerA.id])).violation_count, violationsBefore, "no violation for an absent guest");
  console.log("PASS  guest no-show: ride completed after the free wait, no refund");

  // ================================================================ UC-12 double-booked rooms
  const bookRoom = async (hotelId, roomTypeId, checkIn, checkOut, userId = guest) => {
    const created = (await booking.createHeldBooking({
      userId, hotelId, rooms: [{ roomTypeId, quantity: 1 }], rides: [], checkIn, checkOut, guests: 2, guest: guestDetails, idempotencyKey: null,
    })).row;
    await pay(created, userId);
    return { row: created, itemId: (await one("select id from booking_items where booking_id = $1", [created.id])).id };
  };
  const asHostX = { id: hostX, role: "host" };

  // today..+2 so that the guest is at check-in
  const dbk1 = await bookRoom(hotelX, roomX, day(0), day(2));
  await assert.rejects(roomsGuarantee.reportDoubleBooked({ bookingId: dbk1.row.id, actor: { id: hostY, role: "host" } }), { code: "booking_not_found" }, "only the property's own host reports it");
  await assert.rejects(roomsGuarantee.reportDoubleBooked({ bookingId: dbk1.row.id, actor: { id: other, role: "customer" } }), { code: "booking_not_found" });
  const future = await bookRoom(hotelFar, roomFar, day(30), day(32));
  await assert.rejects(roomsGuarantee.reportDoubleBooked({ bookingId: future.row.id, actor: asGuest }), { code: "not_at_check_in" }, "a guest reports it at check-in, not before");
  const rep1 = await roomsGuarantee.reportDoubleBooked({ bookingId: dbk1.row.id, actor: asGuest, note: "front desk has no room" });
  assert.equal(rep1.created, true);
  assert.equal((await roomsGuarantee.reportDoubleBooked({ bookingId: dbk1.row.id, actor: asHostX })).id, rep1.id, "one open case per room");
  assert.deepEqual(plain(await one("select kind, type, status, hotel_id from incidents where id = $1", [rep1.id])), { kind: "DOUBLE_BOOKED", type: "DOUBLE_BOOKED", status: "OPEN", hotel_id: hotelX });

  // alternatives: same destination, same or more stars, free on every night, nearest first
  let options = plain(await roomsGuarantee.findAlternatives(rep1.id));
  assert.deepEqual(options.map((o) => o.hotelName), ["hotel-y", "hotel-far"], "nearest first; fewer stars and other destinations are never offered");
  assert.equal(options[0].difference, 330000 - 220000, "the fund pays the difference to the dearer room");
  // a held room is not offered
  const holdLine = { holdId: "11111111-1111-4111-8111-111111111111", roomTypeId: roomY, quantity: 1, checkIn: day(0), checkOut: day(2), capacity: { [day(0)]: 1, [day(1)]: 1 } };
  assert.equal((await store.holdAll({ bookingId: "someone-paying", lines: [holdLine], ttlSeconds: 600 })).ok, true);
  options = plain(await roomsGuarantee.findAlternatives(rep1.id));
  assert.deepEqual(options.map((o) => o.hotelName), ["hotel-far"], "a room another guest is paying for is not offered");
  await store.release("someone-paying");
  await assert.rejects(roomsGuarantee.offerReplacement({ incidentId: rep1.id, adminId: root, roomTypeId: roomX }), { code: "replacement_unavailable" }, "the same room is not an alternative");
  await assert.rejects(roomsGuarantee.answerOffer({ incidentId: rep1.id, customerId: guest, accept: true }), { code: "no_offer" }, "nothing to accept before an offer");

  // first double-booking at the property: the fund pays and the property is warned
  const offer1 = await roomsGuarantee.offerReplacement({ incidentId: rep1.id, adminId: root, roomTypeId: roomY });
  assert.deepEqual([offer1.occurrence, offer1.costBearer], [1, "FUND"]);
  assert.equal((await one("select double_booking_count from hotels where id = $1", [hotelX])).double_booking_count, 1);
  assert.equal((await one("select status, offered_room_type_id from incidents where id = $1", [rep1.id])).status, "VERIFIED");
  assert.ok(await one("select 1 from notification_outbox where template = 'double_booking_warning' and recipient = 'host-x@example.invalid'"), "the property is warned");
  assert.ok(await one("select 1 from notification_outbox where template = 'room_replacement_offer' and booking_id = $1", [dbk1.row.id]), "the guest is offered the room");
  await assert.rejects(roomsGuarantee.answerOffer({ incidentId: rep1.id, customerId: other, accept: true }), { code: "incident_not_found" }, "only the guest answers");
  const moved = await roomsGuarantee.answerOffer({ incidentId: rep1.id, customerId: guest, accept: true });
  assert.equal(moved.outcome, "moved");
  assert.deepEqual((await q("select status, room_type_id from booking_items where booking_id = $1 order by created_at, id", [dbk1.row.id])).map((r) => `${r.status}:${r.room_type_id === roomY ? "Y" : "X"}`).sort(), ["CONFIRMED:Y", "MOVED:X"]);
  assert.equal((await one("select hotel_id from bookings where id = $1", [dbk1.row.id])).hotel_id, hotelY, "the booking follows the room");
  assert.equal(await status(dbk1.row.id), "confirmed");
  const movedRow = await one("select status, resolution, cost_bearer, cost_amount, penalty from incidents where id = $1", [rep1.id]);
  assert.deepEqual([movedRow.status, movedRow.resolution, movedRow.cost_bearer, movedRow.cost_amount, movedRow.penalty], ["RESOLVED", "moved", "FUND", 110000, 0], "the guest keeps the price they paid; the fund pays the dearer room's difference");
  assert.equal((await q("select 1 from refunds where booking_id = $1", [dbk1.row.id])).length, 0);
  assert.equal((await store.checkActive(`move:${rep1.id}`)).active, false, "the temporary hold is gone");
  assert.equal((await one("select count(*)::int as n from booking_items where room_type_id = $1 and status = 'CONFIRMED'", [roomX])).n, 0, "the original room is free again");
  await assert.rejects(roomsGuarantee.answerOffer({ incidentId: rep1.id, customerId: guest, accept: false }), { code: "no_offer" }, "an answered offer is final");
  console.log("PASS  double-booked room: replacement accepted, booking moved, fund pays, property warned");

  // second double-booking at the same property: the property pays
  const dbk2 = await bookRoom(hotelX, roomX, day(0), day(2), guest);
  const rep2 = await roomsGuarantee.reportDoubleBooked({ bookingId: dbk2.row.id, actor: asHostX });
  const offer2 = await roomsGuarantee.offerReplacement({ incidentId: rep2.id, adminId: root, roomTypeId: roomFar });
  assert.deepEqual([offer2.occurrence, offer2.costBearer], [2, "PROPERTY"], "from the second time the property pays");
  assert.ok(await one("select 1 from notification_outbox where template = 'double_booking_charge' and recipient = 'host-x@example.invalid'"), "the property is told it is charged");
  // the guest declines: full refund + compensation
  const declinedOffer = await roomsGuarantee.answerOffer({ incidentId: rep2.id, customerId: guest, accept: false });
  assert.equal(declinedOffer.outcome, "refund_with_compensation");
  assert.deepEqual([declinedOffer.refund, declinedOffer.compensation, declinedOffer.costBearer], [220000, 22000, "PROPERTY"]);
  assert.deepEqual((await q("select kind, amount from refunds where booking_id = $1 order by kind", [dbk2.row.id])).map((r) => `${r.kind}:${r.amount}`), ["compensation:22000", "guarantee:220000"]);
  const declinedRow = await one("select status, penalty, cost_bearer, cost_amount from incidents where id = $1", [rep2.id]);
  assert.deepEqual([declinedRow.status, declinedRow.penalty, declinedRow.cost_bearer, declinedRow.cost_amount], ["RESOLVED", 22000, "PROPERTY", 22000], "the property is charged the compensation");
  assert.equal(await status(dbk2.row.id), "cancelled");
  await payments.settleRefunds(plain(declinedOffer.refundIds));
  console.log("PASS  second double-booking is charged to the property; declining refunds with compensation");

  // no room found: refund + compensation, first time for a different property uses the fund
  const hostFarUser = await user("host-far", "host");
  await q("insert into host_properties (host_id, hotel_id, name, type, address, city, status) values ($1, $2, 'F', 'hotel', 'a', 'b', 'live')", [hostFarUser, hotelFar]);
  const dbk3 = await bookRoom(hotelFar, roomFar, day(5), day(6));
  const rep3 = await roomsGuarantee.reportDoubleBooked({ bookingId: dbk3.row.id, actor: { id: hostFarUser, role: "host" } });
  const noRoom = await roomsGuarantee.refundNoRoom({ incidentId: rep3.id, adminId: root, compensation: 5000 });
  assert.deepEqual([noRoom.refund, noRoom.compensation, noRoom.costBearer, noRoom.occurrence], [99000, 5000, "FUND", 1]);
  await assert.rejects(roomsGuarantee.refundNoRoom({ incidentId: rep3.id, adminId: root }), { code: "incident_not_open" });
  await assert.rejects(roomsGuarantee.refundNoRoom({ incidentId: (await roomsGuarantee.reportDoubleBooked({ bookingId: (await bookRoom(hotelFar, roomFar, day(8), day(9))).row.id, actor: { id: hostFarUser, role: "host" } })).id, adminId: root, compensation: 99999999 }), { code: "invalid_compensation" });
  console.log("PASS  no replacement room: full refund and compensation, admin may set the amount");

  // a report that is not confirmed is closed with a reason
  const dbk4 = await bookRoom(hotelFar, roomFar, day(12), day(13));
  const rep4 = await roomsGuarantee.reportDoubleBooked({ bookingId: dbk4.row.id, actor: { id: hostFarUser, role: "host" } });
  await assert.rejects(roomsGuarantee.rejectDoubleBooking({ incidentId: rep4.id, adminId: root, reason: " " }), { code: "reason_required" });
  await roomsGuarantee.rejectDoubleBooking({ incidentId: rep4.id, adminId: root, reason: "Phòng vẫn còn" });
  assert.equal((await one("select status from incidents where id = $1", [rep4.id])).status, "CLOSED");
  assert.equal((await one("select double_booking_count from hotels where id = $1", [hotelFar])).double_booking_count, 1, "only verified cases are counted: the refunded one, not the rejected report or the failed attempt");
  assert.equal(await status(dbk4.row.id), "confirmed");
  console.log("PASS  an unconfirmed room report is closed without any change to the booking");

  // offered room taken by someone else before the guest answers -> refund path
  const dbk5 = await bookRoom(hotelX, roomX, day(20), day(22));
  const rep5 = await roomsGuarantee.reportDoubleBooked({ bookingId: dbk5.row.id, actor: asHostX });
  await roomsGuarantee.offerReplacement({ incidentId: rep5.id, adminId: root, roomTypeId: roomY });
  await bookRoom(hotelY, roomY, day(20), day(22), other); // the offered room is sold to another guest
  const lost = await roomsGuarantee.answerOffer({ incidentId: rep5.id, customerId: guest, accept: true });
  assert.equal(lost.outcome, "refund_with_compensation", "an offer that is gone becomes a refund with compensation");
  assert.equal(lost.costBearer, "PROPERTY", "third verified case at the property");
  console.log("PASS  an offered room that was sold meanwhile falls back to refund and compensation");

  // two guests answer at once: one booking, no oversell
  const roomRace = await mkRoom(hotelY, 150000, 1);
  const rA = await bookRoom(hotelX, roomX, day(40), day(41));
  const rB = await bookRoom(hotelFar, roomFar, day(40), day(41), other);
  const incA = await roomsGuarantee.reportDoubleBooked({ bookingId: rA.row.id, actor: asHostX });
  const incB = await roomsGuarantee.reportDoubleBooked({ bookingId: rB.row.id, actor: { id: hostFarUser, role: "host" } });
  await roomsGuarantee.offerReplacement({ incidentId: incA.id, adminId: root, roomTypeId: roomRace });
  await roomsGuarantee.offerReplacement({ incidentId: incB.id, adminId: root, roomTypeId: roomRace });
  const race = await Promise.allSettled([
    roomsGuarantee.answerOffer({ incidentId: incA.id, customerId: guest, accept: true }),
    roomsGuarantee.answerOffer({ incidentId: incB.id, customerId: other, accept: true }),
  ]);
  assert.equal(race.filter((r) => r.status === "fulfilled" && r.value.outcome === "moved").length, 1, "exactly one guest gets the single room");
  assert.equal((await one("select count(*)::int as n from booking_items where room_type_id = $1 and status = 'CONFIRMED'", [roomRace])).n, 1);
  console.log("PASS  concurrent answers never oversell a replacement room");

  // everything the guarantee did is auditable
  assert.ok((await one("select count(*)::int as n from admin_audit_log where entity_type = 'incident'")).n >= 8);
  assert.equal((await one("select count(*)::int as n from incidents where status in ('OPEN', 'VERIFIED') and due_at < now()")).n, 0);
  console.log("\nIncident suite passed.");
} finally {
  await pg.close();
  await redisStoreClose();
}
