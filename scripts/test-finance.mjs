// Reconciliation and payouts (report UC-14): payments and refunds are compared with the
// gateway's records, what does not agree stays out of the payout, properties are paid the
// room value less 10% and partners the completed rides less 15% and penalties, and a batch is
// paid once. Disposable PostgreSQL (PGlite) with the real migrations; no network. Run:
//   node scripts/test-finance.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { createLoader } from "./lib/load-ts.mjs";

const HOUR = 3_600_000;
const plain = (value) => JSON.parse(JSON.stringify(value));
const inHours = (hours) => new Date(Date.now() + hours * HOUR).toISOString();
const day = (offset) => new Date(Date.now() + 7 * HOUR + offset * 86_400_000).toISOString().slice(0, 10);

const migrations = new URL("../supabase/migrations/", import.meta.url);
const files = readdirSync(migrations).filter((name) => /^\d+.*\.sql$/.test(name)).sort();

const pg = new PGlite();
try {
  await pg.exec("create role anon nologin; create role authenticated nologin;");
  for (const file of files) await pg.exec(readFileSync(new URL(file, migrations), "utf8"));

  const secret = "test-secret";
  const db = { dbQuery: async (sql, args) => (await pg.query(sql, args)).rows, withTransaction: (fn) => pg.transaction(fn) };
  const base = createLoader({ overrides: { "../db": db } });
  const { createMemoryHoldStore } = base.load("src/lib/holds/memory.ts");
  const store = createMemoryHoldStore();
  const { createMockGateway, mockToken } = base.load("src/lib/payments/mock.ts");
  const ledgerModule = base.load("src/lib/payments/mock-ledger.ts");
  const ledger = ledgerModule.createDbLedger();
  const gateway = createMockGateway({ secret, pageUrl: "https://example.test/payment/mock", ledger });
  const holdTypes = base.load("src/lib/holds/types.ts");
  const holds = { ...holdTypes, getHoldStore: () => store };
  const overrides = {
    "./db": db, "../db": db, "./holds": holds, "../holds": holds,
    "./index": { getGateway: () => gateway, mockSecret: () => secret },
    "../payments": { getGateway: () => gateway },
  };
  const { load } = createLoader({ overrides });
  const booking = load("src/lib/booking.ts");
  const payments = load("src/lib/payments/service.ts");
  const trips = load("src/lib/transport/trips.ts");
  const admin = load("src/lib/transport/admin.ts");
  const policy = load("src/lib/finance/policy.ts");
  const reconcile = load("src/lib/finance/reconcile.ts");
  const payouts = load("src/lib/finance/payouts.ts");
  const queries = load("src/lib/finance/queries.ts");

  const q = async (sql, args) => (await pg.query(sql, args)).rows;
  const one = async (sql, args) => (await q(sql, args))[0];

  // ---------------------------------------------------------------- cycles
  assert.equal(policy.cycleOfDate("2026-12-01"), "2026-12-W1");
  assert.equal(policy.cycleOfDate("2026-12-07"), "2026-12-W1");
  assert.equal(policy.cycleOfDate("2026-12-08"), "2026-12-W2");
  assert.equal(policy.cycleOfDate("2026-12-31"), "2026-12-W5");
  const w5 = policy.cycleRange("2026-12-W5");
  assert.deepEqual([w5.from, w5.to], ["2026-12-29", "2026-12-31"], "the last week takes the rest of the month");
  assert.equal(w5.endsAt.toISOString(), "2026-12-31T17:00:00.000Z", "a cycle ends at midnight Vietnam time");
  assert.deepEqual([policy.cycleRange("2026-02-W4").to, policy.cycleRange("2028-02-W5").from], ["2026-02-28", "2028-02-29"]);
  for (const bad of ["2026-02-W5", "2026-13-W1", "2026-12-W6", "nope"]) assert.throws(() => policy.cycleRange(bad), { code: "invalid_cycle" });
  assert.equal(policy.commissionOf(220000, 0.1), 22000);
  assert.equal(policy.commissionOf(100001, 0.15), 15000);
  const ended = policy.endedCycles(Date.parse("2026-12-15T05:00:00Z"), 3);
  assert.deepEqual(plain(ended), ["2026-12-W2", "2026-12-W1", "2026-11-W5"], "only cycles that have ended, newest first");
  console.log("PASS  payout cycles and commission");

  // ---------------------------------------------------------------- matching rules
  const known = (entries) => new Map(entries);
  const matchRun = (over = {}) => reconcile.matchTransactions({
    payments: [], refunds: [], gateway: [], knownPayments: known([]), knownRefunds: known([]), acknowledged: new Set(), ...over,
  });
  const pay1 = { id: "p1", bookingId: "b1", txnRef: "T1", amount: 1000 };
  const res = (items) => plain(items.map((i) => `${i.kind}:${i.ref}:${i.result}`));
  assert.deepEqual(res(matchRun({ payments: [pay1], gateway: [{ kind: "PAYMENT", ref: "T1", amount: 1000, success: true }] })), ["PAYMENT:T1:MATCHED"]);
  assert.deepEqual(res(matchRun({ payments: [pay1], gateway: [{ kind: "PAYMENT", ref: "T1", amount: 900, success: true }] })), ["PAYMENT:T1:AMOUNT_MISMATCH"]);
  assert.deepEqual(res(matchRun({ payments: [pay1], gateway: [{ kind: "PAYMENT", ref: "T1", amount: 1000, success: false }] })), ["PAYMENT:T1:STATUS_MISMATCH"]);
  assert.deepEqual(res(matchRun({ payments: [pay1] })), ["PAYMENT:T1:MISSING_AT_GATEWAY"]);
  assert.deepEqual(res(matchRun({ gateway: [{ kind: "PAYMENT", ref: "X", amount: 5, success: true }] })), ["PAYMENT:X:MISSING_LOCALLY"]);
  assert.deepEqual(res(matchRun({ gateway: [{ kind: "PAYMENT", ref: "X", amount: 5, success: false }] })), [], "a failed attempt at the bank is not a payment");
  assert.deepEqual(res(matchRun({ gateway: [{ kind: "PAYMENT", ref: "X", amount: 5, success: true }], knownPayments: known([["X", { status: "SUCCESS", reconciled: true }]]) })), [], "settled in an earlier cycle");
  assert.deepEqual(res(matchRun({ gateway: [{ kind: "REFUND", ref: "R", amount: 5, success: true }], acknowledged: new Set(["REFUND|R"]) })), [], "a record the admin already looked at");
  assert.deepEqual(res(matchRun({ refunds: [{ id: "r1", bookingId: "b1", requestId: "R1", amount: 10 }], gateway: [{ kind: "REFUND", ref: "R1", amount: 10, success: true }] })), ["REFUND:R1:MATCHED"]);
  console.log("PASS  matching by reference, amount and status");

  // ---------------------------------------------------------------- fixtures
  await pg.exec("insert into destinations (slug, name, region, lat, lng) values ('dn', 'Đà Nẵng', 'R', 1, 1);");
  const dnId = (await one("select id from destinations")).id;
  const user = async (name, role = "customer") => (await one(
    "insert into users (email, full_name, role) values ($1, $2, $3) returning id", [`${name}@example.invalid`, name, role])).id;
  const [guest, root, hostX, hostY, partnerUserA] = [await user("guest"), await user("root", "admin"), await user("host-x", "host"), await user("host-y", "host"), await user("partner-a", "partner")];
  const mkHotel = async (slug) => (await one(
    `insert into hotels (slug, name, destination_id, type, stars, rating, address, lat, lng, description, price_from, original_price_from)
     values ($1, $1, $2, 'hotel', 3, 8, 'x', 1, 1, 'x', 100, 100) returning id`, [slug, dnId])).id;
  const hotelX = await mkHotel("hotel-x");
  const hotelY = await mkHotel("hotel-y");
  const mkRoom = async (hotelId, left = 5) => (await one(
    `insert into room_types (hotel_id, name, size_m2, bed, price, original_price, rooms_left, max_guests, tax_rate, refundable)
     values ($1, 'Room', 20, 'Double', 100000, 100000, $2, 2, 0.1, true) returning id`, [hotelId, left])).id;
  const roomX = await mkRoom(hotelX);
  const roomY = await mkRoom(hotelY);
  await q("insert into host_properties (host_id, hotel_id, name, type, address, city, status) values ($1, $2, 'X', 'hotel', 'a', 'b', 'live'), ($3, $4, 'Y', 'hotel', 'a', 'b', 'live')", [hostX, hotelX, hostY, hotelY]);
  const partnerA = await admin.createPartner(root, { name: "Cars A", licenceNo: "LIC-A", contractNo: "CT-A", slaResponseMinutes: 30, status: "ACTIVE" });
  await q("update users set partner_id = $2 where id = $1", [partnerUserA, partnerA.id]);
  const sedan = await admin.createFare(root, {
    partnerId: partnerA.id, destinationId: dnId, direction: "to_property", origin: "Sân bay", destination: "Khu vực Đà Nẵng",
    vehicleType: "Xe 4 chỗ", capacity: 3, luggageLimit: 3, price: 200000,
  });
  const car = (await admin.addVehicle(partnerA.id, { plateNumber: "43A-111.11", vehicleType: "Xe 4 chỗ", capacity: 4 })).id;
  const driver = (await admin.addDriver(partnerA.id, { name: "An", phone: "0901000001" })).id;
  const who = { partnerId: partnerA.id, actorId: partnerUserA };

  const cycle = policy.cycleAt(Date.now());
  const range = policy.cycleRange(cycle);
  const afterCycle = range.endsAt.getTime() + HOUR; // pretend the cycle is over
  const guestDetails = { name: "G", email: "g@example.invalid", phone: null, requests: null, arrivalTime: null };

  const notify = async (payment, result = "success") => {
    const notification = gateway.verifyNotification({
      ref: payment.txnRef, amount: String(payment.amount), token: mockToken(secret, payment.txnRef, payment.amount), result,
    });
    await ledgerModule.recordMockPayment(notification); // the bank's own record
    return payments.handlePaymentNotification(notification);
  };
  const pay = async (row) => notify(await payments.createPaymentSession({ bookingId: row.id, userId: guest, ip: "1.2.3.4" }));
  // a stay that has already ended, inside the cycle
  const pastStay = (bookingId) => q("update booking_items set check_in = $2::date - 2, check_out = $2::date where booking_id = $1 and item_type = 'ROOM'", [bookingId, range.to]);
  // `ended = false` keeps the stay in the future so it can still be cancelled. Moving it into the
  // past first made the cancellation below fail on the last days of every payout cycle, when
  // "cycle end - 2 days" is already today or earlier.
  const roomBooking = async (hotelId, roomTypeId, checkIn = day(40), checkOut = day(42), ended = true) => {
    const row = (await booking.createHeldBooking({ userId: guest, hotelId, rooms: [{ roomTypeId, quantity: 1 }], rides: [], checkIn, checkOut, guests: 2, guest: guestDetails, idempotencyKey: null })).row;
    await pay(row);
    if (ended) await pastStay(row.id);
    return row;
  };
  const completedRide = async (over = {}) => {
    const row = (await booking.createHeldBooking({
      userId: guest, hotelId: hotelX, rooms: [], rides: [{ routeFareId: sedan.id, pickupTime: inHours(72 + (over.offset ?? 0)), passengers: 2, luggage: 1, landingTime: null }],
      checkIn: day(60), checkOut: day(62), guests: 2, guest: guestDetails, idempotencyKey: null,
    })).row;
    await pay(row);
    const item = await one("select id from booking_items where booking_id = $1", [row.id]);
    const trip = await one("select id from trips where item_id = $1", [item.id]);
    await trips.assignTrip({ tripId: trip.id, ...who, vehicleId: car, driverId: driver });
    await q("update trips set pickup_time = now() + interval '20 minutes' where id = $1", [trip.id]);
    await trips.completeTrip({ tripId: trip.id, ...who });
    await q("update booking_items set pickup_time = now() - interval '1 hour' where id = $1", [item.id]);
    await q("update trips set pickup_time = now() - interval '1 hour' where id = $1", [trip.id]);
    return { row, itemId: item.id, tripId: trip.id };
  };

  const roomA = await roomBooking(hotelX, roomX);                       // 220,000 to property X
  const roomB = await roomBooking(hotelY, roomY);                       // 220,000 to property Y
  const rideOne = await completedRide();                                // 200,000 to the partner
  const rideTwo = await completedRide({ offset: 1 });                   // 200,000, half refunded for lateness
  await q("update booking_items set refund_total = 100000 where id = $1", [rideTwo.itemId]);
  const lateIncident = (await one(
    `insert into incidents (kind, type, booking_id, item_id, trip_id, hotel_id, status, penalty, cost_bearer, refund_amount, resolved_at)
     values ('TRANSPORT', 'LATE_PICKUP', $1, $2, $3, $4, 'RESOLVED', 40000, 'PARTNER', 100000, now()) returning id`,
    [rideTwo.row.id, rideTwo.itemId, rideTwo.tripId, hotelX])).id;
  const hugeIncident = (await one(
    `insert into incidents (kind, type, booking_id, item_id, trip_id, hotel_id, status, penalty, cost_bearer, resolved_at)
     values ('TRANSPORT', 'DRIVER_NO_SHOW', $1, $2, $3, $4, 'RESOLVED', 900000, 'PARTNER', now()) returning id`,
    [rideOne.row.id, rideOne.itemId, rideOne.tripId, hotelX])).id;
  const doubleIncident = (await one(
    `insert into incidents (kind, type, booking_id, item_id, hotel_id, status, penalty, cost_bearer, resolved_at)
     values ('DOUBLE_BOOKED', 'DOUBLE_BOOKED', $1, $2, $3, 'RESOLVED', 22000, 'PROPERTY', now()) returning id`,
    [roomA.id, (await one("select id from booking_items where booking_id = $1", [roomA.id])).id, hotelX])).id;
  // never part of a payout: a cancelled booking, a walk-in at the desk, a booking nobody paid
  const cancelled = await roomBooking(hotelX, roomX, day(45), day(47), false);
  const cancelResult = await booking.cancelBookingItems({ bookingId: cancelled.id, user: { id: guest, role: "customer" }, reason: "x" });
  await q("update booking_items set check_in = $2::date - 2, check_out = $2::date where booking_id = $1", [cancelled.id, range.to]);
  const desk = load("src/lib/frontdesk/index.ts");
  const walkIn = await desk.createWalkInBooking({ hostId: hostX, roomTypeId: roomX, quantity: 1, checkIn: day(0), checkOut: day(1), guests: 2, guest: { name: "W", phone: "1", email: null }, channel: "WALK_IN" });
  await q("update booking_items set check_in = $2::date - 1, check_out = $2::date where booking_id = $1", [walkIn.id, range.to]);
  await payments.settleRefunds(plain(cancelResult.refundIds));

  // ---------------------------------------------------------------- before reconciling nothing is payable
  await assert.rejects(reconcile.reconcileCycle({ cycle, adminId: root }), { code: "cycle_not_ended" });
  await assert.rejects(reconcile.reconcileCycle({ cycle: "bad", adminId: root, now: afterCycle }), { code: "invalid_cycle" });

  // ---------------------------------------------------------------- the bank disagrees with us
  const paymentOf = (bookingId) => one("select * from payments where booking_id = $1 and status = 'SUCCESS'", [bookingId]);
  const roomBPayment = await paymentOf(roomB.id);
  await q("update mock_gateway_ledger set amount = amount - 1000 where ref = $1", [roomBPayment.txn_ref]); // amount differs
  const lostPayment = await paymentOf(rideOne.row.id);
  await q("delete from mock_gateway_ledger where ref = $1", [lostPayment.txn_ref]);                         // bank has no record
  await q("insert into mock_gateway_ledger (kind, ref, txn_ref, amount, status) values ('PAYMENT', 'GHOST-1', 'GHOST-1', 70000, 'SUCCESS')");

  const run1 = await reconcile.reconcileCycle({ cycle, adminId: root, now: afterCycle });
  const flagged = await q("select kind, ref, result, resolved from reconciliation_items where batch_id = $1 and result <> 'MATCHED' order by ref", [run1.batchId]);
  assert.deepEqual(plain(flagged.map((r) => `${r.ref === "GHOST-1" ? "ghost" : r.result}`)).sort(), ["AMOUNT_MISMATCH", "MISSING_AT_GATEWAY", "ghost"].sort());
  assert.equal(flagged.find((r) => r.ref === "GHOST-1").result, "MISSING_LOCALLY");
  assert.equal(run1.discrepancies, 3);
  const refundRow = await one("select reconciled from refunds where booking_id = $1", [cancelled.id]);
  assert.equal(refundRow.reconciled, true, "the refund the gateway also has is matched");
  assert.equal((await paymentOf(roomA.id)).reconciled, true);
  assert.equal((await paymentOf(roomBPayment.booking_id)).reconciled, false, "a flagged payment is not reconciled");
  assert.equal((await paymentOf(rideOne.row.id)).reconciled, false);
  console.log("PASS  reconciliation flags amount differences, missing records and unknown bank transactions");

  // ---------------------------------------------------------------- drafts leave flagged and ineligible items out
  const lines = async (batchId) => (await q("select p.*, h.name as hotel, a.name as partner from payouts p left join hotels h on h.id = p.hotel_id left join partners a on a.id = p.partner_id where batch_id = $1", [batchId])).map(plain);
  let draft = await lines(run1.batchId);
  assert.deepEqual(draft.map((l) => l.hotel ?? l.partner).sort(), ["Cars A", "hotel-x"], "room Y (amount differs) and the first ride (no bank record) are flagged and left out");
  const lineX = draft.find((l) => l.hotel === "hotel-x");
  // room A: 200,000 + 20,000 tax, less 10%, less the 22,000 double-booking charge
  assert.deepEqual([lineX.payee_type, lineX.hotel, lineX.gross_amount, lineX.commission, lineX.penalty, lineX.net_amount, lineX.status], ["PROPERTY", "hotel-x", 220000, 22000, 22000, 176000, "DRAFT"]);
  assert.equal((await one("select payout_id from incidents where id = $1", [doubleIncident])).payout_id, lineX.id);
  assert.equal((await one("select count(*)::int as n from booking_items where payout_id is not null")).n, 2, "room A and ride two only: cancelled, walk-in and flagged items are untouched");
  assert.equal((await one("select status from payout_batches where id = $1", [run1.batchId])).status, "DRAFT");
  console.log("PASS  the draft excludes flagged, cancelled and desk bookings and deducts the property's penalty");

  // ---------------------------------------------------------------- resolving a flag and running again
  const itemId = (await one("select id from reconciliation_items where batch_id = $1 and result = 'AMOUNT_MISMATCH'", [run1.batchId])).id;
  await assert.rejects(reconcile.resolveDiscrepancy({ itemId, adminId: root, note: " " }), { code: "note_required" });
  await assert.rejects(reconcile.resolveDiscrepancy({ itemId: "00000000-0000-4000-8000-000000000000", adminId: root, note: "x" }), { code: "item_not_found" });
  assert.equal((await reconcile.resolveDiscrepancy({ itemId, adminId: root, note: "Ngân hàng xác nhận sai lệch phí" })).needsNewRun, true);
  await assert.rejects(reconcile.resolveDiscrepancy({ itemId, adminId: root, note: "again" }), { code: "nothing_to_resolve" });
  const ghostId = (await one("select id from reconciliation_items where batch_id = $1 and ref = 'GHOST-1'", [run1.batchId])).id;
  await reconcile.resolveDiscrepancy({ itemId: ghostId, adminId: root, note: "Giao dịch của hệ thống khác" });
  assert.equal((await paymentOf(roomBPayment.booking_id)).reconciled, true);

  const run2 = await reconcile.reconcileCycle({ cycle, adminId: root, now: afterCycle });
  assert.notEqual(run2.batchId, run1.batchId);
  assert.equal((await one("select count(*)::int as n from payout_batches where cycle = $1", [cycle])).n, 1, "running the cycle again replaces the unapproved batch");
  assert.equal((await one("select count(*)::int as n from payouts where batch_id = $1", [run1.batchId])).n, 0);
  assert.equal(run2.discrepancies, 1, "only the missing record is still open (the resolved unknown record is not flagged again)");
  assert.equal((await one("select count(*)::int as n from reconciliation_items where batch_id = $1 and resolved", [run2.batchId])).n, 1);
  draft = await lines(run2.batchId);
  const byPayee = Object.fromEntries(draft.map((l) => [l.hotel ?? l.partner, l]));
  assert.deepEqual(Object.keys(byPayee).sort(), ["Cars A", "hotel-x", "hotel-y"], "the first ride is still flagged, but the second ride and room Y are payable");
  const lineY = byPayee["hotel-y"];
  assert.deepEqual([lineY.gross_amount, lineY.commission, lineY.penalty, lineY.net_amount], [220000, 22000, 0, 198000]);
  const lineP = byPayee["Cars A"];
  // ride two: 200,000 less the 100,000 refunded to the guest, 15% commission, 40,000 late penalty;
  // the 900,000 penalty is larger than what is left and carries over
  assert.deepEqual([lineP.payee_type, lineP.gross_amount, lineP.commission, lineP.penalty, lineP.net_amount], ["PARTNER", 100000, 15000, 40000, 45000]);
  assert.equal((await one("select payout_id from incidents where id = $1", [lateIncident])).payout_id, lineP.id);
  assert.equal((await one("select payout_id from incidents where id = $1", [hugeIncident])).payout_id, null, "a penalty bigger than the payout is carried over");
  assert.equal(byPayee["hotel-x"].penalty, 22000);
  console.log("PASS  resolving a flag and running again drafts the payouts: 10%, 15%, penalties, carry-over");

  // ---------------------------------------------------------------- review, late change, approval
  assert.equal((await payouts.leaveForReview({ batchId: run2.batchId, adminId: root })).status, "NEEDS_REVIEW");
  assert.equal((await one("select status from payouts where id = $1", [lineP.id])).status, "NEEDS_REVIEW");
  await q("update booking_items set refund_total = 50000 where id = (select id from booking_items where booking_id = $1)", [roomB.id]); // a late refund after the draft
  const blocked = await payouts.approveBatch({ batchId: run2.batchId, adminId: root });
  assert.equal(blocked.status, "NEEDS_REVIEW");
  assert.equal(blocked.flagged.length, 1, "only the line whose items changed is flagged");
  assert.equal((await one("select count(*)::int as n from payouts where batch_id = $1 and status = 'PAID'", [run2.batchId])).n, 0, "nothing in the batch is paid");
  assert.equal((await one("select count(*)::int as n from notification_outbox where template = 'payout_paid'")).n, 0);
  await q("update booking_items set refund_total = 0 where id = (select id from booking_items where booking_id = $1)", [roomB.id]);

  const [first, second] = await Promise.allSettled([
    payouts.approveBatch({ batchId: run2.batchId, adminId: root }),
    payouts.approveBatch({ batchId: run2.batchId, adminId: root }),
  ]);
  const results = [first, second].map((r) => r.value);
  assert.deepEqual(results.map((r) => r?.status), ["PAID", "PAID"], JSON.stringify([first, second]));
  assert.equal(results.filter((r) => r.reused).length, 1, "exactly one approval pays; the other returns the stored result");
  const paid = await q("select status, transfer_ref, net_amount from payouts where batch_id = $1 order by id", [run2.batchId]);
  assert.ok(paid.every((row) => row.status === "PAID" && /^SIM-\d{8}-[0-9A-F]{8}$/.test(row.transfer_ref)));
  assert.equal(new Set(paid.map((row) => row.transfer_ref)).size, paid.length, "every line has its own reference");
  assert.deepEqual(plain(results.map((r) => r.lines.map((l) => l.transfer_ref).sort())[0]), plain(results.map((r) => r.lines.map((l) => l.transfer_ref).sort())[1]), "both calls report the same references");
  assert.equal((await one("select status from payout_batches where id = $1", [run2.batchId])).status, "PAID");
  const notices = await q("select recipient, payload from notification_outbox where template = 'payout_paid' order by recipient");
  assert.deepEqual(plain(notices.map((n) => n.recipient)), ["host-x@example.invalid", "host-y@example.invalid", "partner-a@example.invalid"], "each payee is told once");
  assert.equal(notices.find((n) => n.recipient === "partner-a@example.invalid").payload.net, 45000);
  assert.equal((await payouts.approveBatch({ batchId: run2.batchId, adminId: root })).reused, true);
  await assert.rejects(payouts.leaveForReview({ batchId: run2.batchId, adminId: root }), { code: "batch_paid" });
  console.log("PASS  a late change blocks the batch; approval pays once and tells every payee");

  // ---------------------------------------------------------------- nothing is paid twice
  const run3 = await reconcile.reconcileCycle({ cycle, adminId: root, now: afterCycle });
  assert.equal(run3.lines, 0, "paid items and penalties are not paid again");
  await assert.rejects(payouts.approveBatch({ batchId: run3.batchId, adminId: root }), { code: "nothing_to_pay" });
  assert.equal((await one("select count(*)::int as n from payouts")).n, 3);

  // the flagged first ride is paid once its flag is resolved
  const lostId = (await one("select id from reconciliation_items where batch_id = $1 and result = 'MISSING_AT_GATEWAY'", [run3.batchId])).id;
  await reconcile.resolveDiscrepancy({ itemId: lostId, adminId: root, note: "Ngân hàng gửi lại sao kê" });
  const run4 = await reconcile.reconcileCycle({ cycle, adminId: root, now: afterCycle });
  const carried = (await lines(run4.batchId))[0];
  assert.deepEqual([carried.partner, carried.gross_amount, carried.commission, carried.penalty, carried.net_amount], ["Cars A", 200000, 30000, 0, 170000], "the carried 900,000 penalty is still more than this payout");
  const done = await payouts.approveBatch({ batchId: run4.batchId, adminId: root });
  assert.equal(done.status, "PAID");

  // ---------------------------------------------------------------- views
  const overview = plain(await queries.loadFinance(cycle));
  assert.equal(overview.batch.status, "PAID");
  assert.equal(overview.lines.length, 1);
  const hostLines = plain(await queries.paidPayoutsFor("hotels", [hotelX]));
  assert.deepEqual(hostLines.map((l) => l.net), [176000]);
  const partnerLines = plain(await queries.paidPayoutsFor("partner", [partnerA.id]));
  assert.deepEqual(partnerLines.map((l) => l.net).sort(), [170000, 45000]);
  assert.equal((await queries.recentBatches()).length, 2, "two paid batches; the unapproved ones were replaced");
  assert.ok((await one("select count(*)::int as n from admin_audit_log where action in ('reconciliation_run', 'payout_batch_paid', 'reconciliation_resolved')")).n >= 8);
  console.log("PASS  paid lines appear for the property and the partner; nothing is paid twice");
  console.log("\nFinance suite passed.");
} finally {
  await pg.close();
}
