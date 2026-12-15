// Payments and refunds (report 4.2.1.9, 4.2.1.10, NFR-03): gateway signing, payment
// sessions, idempotent notifications, the late-callback rule, refunds and their retry.
// Disposable PostgreSQL (PGlite) with the real migrations; no network. Run:
//   node scripts/test-payments.mjs
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { createLoader } from "./lib/load-ts.mjs";

const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

// ------------------------------------------------------------------ VNPay signing
{
  const { load } = createLoader();
  const { createVnpayGateway, signingString, vnpayDate } = load("src/lib/payments/vnpay.ts");
  const calls = [];
  const gateway = createVnpayGateway({
    tmnCode: "TESTCODE",
    hashSecret: "secret-key",
    paymentUrl: "https://pay.example/vpcpay.html",
    apiUrl: "https://pay.example/api",
    fetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return Response.json({ vnp_ResponseCode: "00", vnp_TransactionNo: "RF123" });
    },
  });
  assert.equal(vnpayDate(new Date("2030-01-01T17:30:05Z")), "20300102003005", "Vietnam time, GMT+7");
  assert.equal(signingString({ b: "x y", a: "1&2", empty: "" }), "a=1%262&b=x+y", "sorted, encoded, empty skipped");

  const url = new URL(gateway.createPaymentUrl({
    txnRef: "SBREF1", amount: 1234000, orderInfo: "Thanh toan dat phong", ip: "1.2.3.4",
    expiresAt: new Date("2030-01-01T10:15:00Z"), returnUrl: "https://shop.example/return", now: new Date("2030-01-01T10:00:00Z"),
  }));
  const query = Object.fromEntries(url.searchParams);
  assert.equal(query.vnp_Amount, "123400000", "VNPay counts in hundredths of a dong");
  assert.equal(query.vnp_TmnCode, "TESTCODE");
  assert.equal(query.vnp_ExpireDate, "20300101171500");
  assert.ok(query.vnp_SecureHash && query.vnp_SecureHash.length === 128, "HMAC-SHA512 in hex");
  const expected = createHmac("sha512", "secret-key").update(signingString(Object.fromEntries(
    Object.entries(query).filter(([key]) => key !== "vnp_SecureHash"),
  ))).digest("hex");
  assert.equal(query.vnp_SecureHash, expected);

  // What VNPay sends back is verified with the same rule; any change breaks it.
  const sign = (params) => ({ ...params, vnp_SecureHash: createHmac("sha512", "secret-key").update(signingString(params)).digest("hex") });
  const paid = sign({ vnp_TxnRef: "SBREF1", vnp_Amount: "123400000", vnp_ResponseCode: "00", vnp_TransactionStatus: "00", vnp_TransactionNo: "14000001" });
  assert.deepEqual({ ...gateway.verifyNotification(paid) }, {
    txnRef: "SBREF1", providerTxnId: "14000001", amount: 1234000, success: true, responseCode: "00",
  });
  assert.equal(gateway.verifyNotification({ ...paid, vnp_Amount: "100" }), null, "tampered amount");
  assert.equal(gateway.verifyNotification({ ...paid, vnp_SecureHash: "0".repeat(128) }), null, "bad signature");
  const unsigned = { ...paid };
  delete unsigned.vnp_SecureHash;
  assert.equal(gateway.verifyNotification(unsigned), null, "no signature");
  const failed = sign({ vnp_TxnRef: "SBREF1", vnp_Amount: "123400000", vnp_ResponseCode: "24", vnp_TransactionNo: "0" });
  assert.equal(gateway.verifyNotification(failed).success, false, "customer cancelled at the bank");

  const refund = await gateway.refund({
    requestId: "req-1", txnRef: "SBREF1", providerTxnId: "14000001", amount: 500000, totalAmount: 1234000,
    paidAt: new Date("2030-01-01T10:05:00Z"), reason: "cancel", ip: "1.2.3.4",
  });
  assert.deepEqual({ ...refund }, { ok: true, providerRef: "RF123" });
  assert.equal(calls[0].body.vnp_TransactionType, "03", "partial refund");
  assert.equal(calls[0].body.vnp_Amount, "50000000");
  const { vnp_SecureHash: refundHash, ...refundBody } = calls[0].body;
  const refundData = [
    refundBody.vnp_RequestId, refundBody.vnp_Version, refundBody.vnp_Command, refundBody.vnp_TmnCode,
    refundBody.vnp_TransactionType, refundBody.vnp_TxnRef, refundBody.vnp_Amount, refundBody.vnp_TransactionNo,
    refundBody.vnp_TransactionDate, refundBody.vnp_CreateBy, refundBody.vnp_CreateDate, refundBody.vnp_IpAddr,
    refundBody.vnp_OrderInfo,
  ].join("|");
  assert.equal(refundHash, createHmac("sha512", "secret-key").update(refundData).digest("hex"), "refund request signature");
  console.log("PASS  VNPay payment URL, notification signature and refund request");
}

// ------------------------------------------------------------------ service scenarios
const migrations = new URL("../supabase/migrations/", import.meta.url);
const files = readdirSync(migrations).filter((name) => /^\d+.*\.sql$/.test(name)).sort();

async function scenarios(label, store) {
  const pg = new PGlite();
  try {
    await pg.exec("create role anon nologin; create role authenticated nologin;");
    for (const file of files) await pg.exec(readFileSync(new URL(file, migrations), "utf8"));
    await pg.exec("insert into destinations (slug, name, region, lat, lng) values ('d', 'D', 'R', 1, 1);");
    const user = async (name) => (await pg.query(
      "insert into users (email, full_name, role) values ($1, $2, 'customer') returning id",
      [`${name}@example.invalid`, name])).rows[0].id;
    const [one, two] = [await user("one"), await user("two")];
    const hotel = (await pg.query(
      `insert into hotels (slug, name, destination_id, type, stars, rating, address, lat, lng, description, price_from, original_price_from)
       values ('pay', 'Pay', (select id from destinations limit 1), 'hotel', 3, 8, 'x', 1, 1, 'x', 100, 100) returning id`)).rows[0].id;
    const room = (await pg.query(
      `insert into room_types (hotel_id, name, size_m2, bed, price, original_price, rooms_left, max_guests, tax_rate, refundable)
       values ($1, 'Room', 20, 'Double', 100000, 100000, 2, 2, 0.1, true) returning id`, [hotel])).rows[0].id;

    const state = { failRefund: false };
    const secret = "test-secret";
    const loader = createLoader();
    const { createMockGateway, mockToken } = loader.load("src/lib/payments/mock.ts");
    const gateway = createMockGateway({ secret, pageUrl: "https://example.test/payment/mock", failRefunds: () => state.failRefund });
    const holdTypes = loader.load("src/lib/holds/types.ts");
    const holds = { ...holdTypes, getHoldStore: () => store };
    const db = { dbQuery: async (sql, args) => (await pg.query(sql, args)).rows, withTransaction: (fn) => pg.transaction(fn) };
    const overrides = {
      "./db": db, "../db": db, "./holds": holds, "../holds": holds,
      "./index": { getGateway: () => gateway, mockSecret: () => secret },
    };
    const { load } = createLoader({ overrides });
    const booking = load("src/lib/booking.ts");
    const payments = load("src/lib/payments/service.ts");

    const checkIn = day(60);
    const checkOut = day(62); // 2 nights x 100 000 x 1.1 = 220 000 per room
    const hold = (userId, rooms = 1) => booking.createHeldBooking({
      userId, hotelId: hotel, rooms: [{ roomTypeId: room, quantity: rooms }], checkIn, checkOut, guests: 2,
      guest: { name: "G", email: "g@example.invalid", phone: null, requests: null, arrivalTime: null },
      idempotencyKey: null,
    });
    const session = (bookingRow, userId) => payments.createPaymentSession({ bookingId: bookingRow.id, userId, ip: "1.2.3.4" });
    const notify = (payment, result = "success", extra = {}) => {
      const notification = gateway.verifyNotification({
        ref: payment.txnRef, amount: String(extra.amount ?? payment.amount),
        token: mockToken(secret, payment.txnRef, extra.amount ?? payment.amount), result, ...(extra.providerTxnId ? { providerTxnId: extra.providerTxnId } : {}),
      });
      assert.ok(notification, "the mock gateway signs its notifications");
      return payments.handlePaymentNotification(notification);
    };
    const bookingStatus = async (id) => (await pg.query("select status from bookings where id = $1", [id])).rows[0].status;
    const one_ = async (sql, args) => (await pg.query(sql, args)).rows[0];
    const refundsOf = async (id) => (await pg.query("select kind, amount, status, attempts from refunds where booking_id = $1 order by created_at, id", [id])).rows;

    // ---- opening a session
    const first = (await hold(one)).row;
    assert.equal(first.total, 220000);
    const opened = await session(first, one);
    assert.equal(opened.amount, 220000, "the price locked when the rooms were held");
    assert.equal(opened.provider, "mock");
    assert.match(opened.paymentUrl, /payment\/mock\?ref=SB/);
    assert.ok(Math.abs(Date.parse(opened.expiresAt) - Date.now() - 15 * 60_000) < 5_000, "session lasts 15 minutes");
    const heldState = await store.checkActive(first.id);
    assert.equal(heldState.paymentOpen, true, `${label}: hold marked payment-open`);
    assert.ok(Math.abs(heldState.expiresAt.getTime() - Date.now() - 20 * 60_000) < 5_000, "hold = session expiry + 5 minutes");
    await assert.rejects(session(first, two), { code: "forbidden", status: 403 });
    await assert.rejects(payments.createPaymentSession({ bookingId: randomUUID(), userId: one, ip: "x" }), { code: "booking_not_found" });

    // ---- bad notifications change nothing
    assert.deepEqual({ ...(await notify({ ...opened, txnRef: "SBUNKNOWN" })) }, { status: "order_not_found" });
    assert.deepEqual({ ...(await notify(opened, "success", { amount: 1000 })) }, { status: "invalid_amount" });
    assert.equal((await one_("select status from payments where id = $1", [opened.paymentId])).status, "PENDING");

    // ---- failure keeps the hold and allows another attempt
    assert.equal((await notify(opened, "failed")).status, "failed");
    assert.equal((await one_("select status, failure_code from payments where id = $1", [opened.paymentId])).failure_code, "24");
    assert.equal(await bookingStatus(first.id), "pending_payment");
    assert.equal((await store.checkActive(first.id)).active, true);
    const second = await session(first, one);
    assert.notEqual(second.txnRef, opened.txnRef);

    // ---- success confirms the booking, repeats are harmless
    const done = await notify(second, "success", { providerTxnId: "GW-1" });
    assert.equal(done.status, "processed");
    assert.equal(done.settlement, "applied");
    assert.equal(done.outcome, "confirmed");
    assert.equal(await bookingStatus(first.id), "confirmed");
    assert.equal((await store.checkActive(first.id)).active, false, `${label}: hold released after payment`);
    const paid = await one_("select status, settlement, provider_txn_id, paid_at from payments where id = $1", [second.paymentId]);
    assert.deepEqual([paid.status, paid.settlement, paid.provider_txn_id], ["SUCCESS", "applied", "GW-1"]);
    assert.ok(paid.paid_at);
    for (let repeat = 0; repeat < 3; repeat += 1) {
      const again = await notify(second, "success", { providerTxnId: "GW-1" });
      assert.equal(again.status, "duplicate");
      assert.equal(again.settlement, "applied");
    }
    assert.equal((await pg.query("select count(*)::int as n from notification_outbox where booking_id = $1 and template = 'booking_confirmed'", [first.id])).rows[0].n, 1, "one confirmation email");
    assert.equal((await pg.query("select count(*)::int as n from booking_events where booking_id = $1 and event_type = 'confirmed'", [first.id])).rows[0].n, 1);
    assert.equal((await refundsOf(first.id)).length, 0);
    await assert.rejects(session(first, one), { code: "not_payable", status: 409 });

    // ---- cancelling the paid booking refunds the payment, per the 48 h rule
    const cancelled = await booking.cancelBookingItems({ bookingId: first.id, user: { id: one, role: "customer" }, reason: "plans changed" });
    assert.equal(cancelled.refundIds.length, 1);
    assert.deepEqual((await refundsOf(first.id)).map((r) => [r.kind, r.amount, r.status]), [["cancellation", 220000, "PENDING"]]);
    await payments.settleRefunds(cancelled.refundIds);
    const sent = await one_("select status, provider_ref, attempts from refunds where booking_id = $1", [first.id]);
    assert.equal(sent.status, "SUCCESS");
    assert.match(sent.provider_ref, /^MOCKRF-/);
    assert.equal((await pg.query("select count(*)::int as n from notification_outbox where booking_id = $1 and template = 'refund_issued'", [first.id])).rows[0].n, 1);
    await payments.settleRefunds(cancelled.refundIds);
    assert.equal((await one_("select attempts from refunds where booking_id = $1", [first.id])).attempts, 1, "a finished refund is never sent twice");

    // ---- a refund the gateway turns down is kept and retried
    const flaky = (await hold(one)).row;
    await notify(await session(flaky, one));
    state.failRefund = true;
    const flakyCancel = await booking.cancelBookingItems({ bookingId: flaky.id, user: { id: one, role: "customer" }, reason: null });
    await payments.settleRefunds(flakyCancel.refundIds);
    assert.deepEqual((await refundsOf(flaky.id)).map((r) => [r.status, r.attempts]), [["FAILED", 1]], "cancellation is not lost");
    assert.equal(await bookingStatus(flaky.id), "cancelled");
    await payments.runMaintenance();
    assert.equal((await refundsOf(flaky.id))[0].attempts, 1, "too soon to retry");
    await pg.query("update refunds set updated_at = now() - interval '1 minute' where booking_id = $1", [flaky.id]);
    state.failRefund = false;
    const retried = await payments.runMaintenance();
    assert.equal(retried.refunded, 1);
    assert.deepEqual((await refundsOf(flaky.id)).map((r) => [r.status, r.attempts]), [["SUCCESS", 2]]);

    // ---- late callback: hold ran out, rooms still free -> reconfirmed
    const clockStore = store;
    const late = (await hold(one)).row;
    const lateSession = await session(late, one);
    await store.release(late.id); // the hold is gone ...
    await pg.query("update bookings set expires_at = now() - interval '1 minute' where id = $1", [late.id]);
    assert.equal((await booking.sweepExpiredBookings()).expired, 1);
    assert.equal(await bookingStatus(late.id), "expired");
    const lateDone = await notify(lateSession, "success");
    assert.equal(lateDone.outcome, "reconfirmed");
    assert.equal(lateDone.settlement, "applied");
    assert.equal(await bookingStatus(late.id), "confirmed");
    assert.equal((await refundsOf(late.id)).length, 0);

    // ---- late callback: the rooms went to someone else -> refunded in full, once
    const missed = (await hold(two)).row; // 1 of 2 rooms; `late` holds the other one as paid
    const missedSession = await session(missed, two);
    await store.release(missed.id);
    await pg.query("update bookings set expires_at = now() - interval '1 minute' where id = $1", [missed.id]);
    await booking.sweepExpiredBookings();
    const taker = (await hold(one)).row; // takes the room that `missed` gave up
    await notify(await session(taker, one));
    assert.equal(await bookingStatus(taker.id), "confirmed");
    const lost = await notify(missedSession, "success");
    assert.equal(lost.outcome, "unfulfillable");
    assert.equal(lost.settlement, "refunded");
    assert.equal(await bookingStatus(missed.id), "unfulfillable");
    assert.deepEqual((await refundsOf(missed.id)).map((r) => [r.kind, r.amount, r.status]), [["unfulfillable", 220000, "SUCCESS"]], "full refund");
    assert.equal((await notify(missedSession, "success")).status, "duplicate");
    assert.equal((await notify(missedSession, "success")).status, "duplicate");
    assert.equal((await refundsOf(missed.id)).length, 1, "never refunded twice");

    const cancelFor = (row, userId) => booking.cancelBookingItems({ bookingId: row.id, user: { id: userId, role: "customer" }, reason: null });
    await payments.settleRefunds((await cancelFor(taker, one)).refundIds); // frees one of the two rooms again

    // ---- cancelled while the payment page was open, then the payment arrives
    const dropped = (await hold(two)).row;
    const droppedSession = await session(dropped, two);
    await booking.cancelBookingItems({ bookingId: dropped.id, user: { id: two, role: "customer" }, reason: null });
    assert.equal((await refundsOf(dropped.id)).length, 0, "nothing was paid yet");
    const droppedDone = await notify(droppedSession, "success");
    assert.equal(droppedDone.settlement, "refunded");
    assert.deepEqual((await refundsOf(dropped.id)).map((r) => [r.amount, r.status]), [[220000, "SUCCESS"]]);
    assert.equal(await bookingStatus(dropped.id), "cancelled");

    // ---- paying twice for one booking: the second payment goes back
    const twice = (await hold(one)).row;
    const firstTry = await session(twice, one);
    const secondTry = await session(twice, one);
    assert.equal((await notify(firstTry, "success", { providerTxnId: "T-1" })).settlement, "applied");
    const extra = await notify(secondTry, "success", { providerTxnId: "T-2" });
    assert.equal(extra.settlement, "refunded");
    assert.equal(extra.outcome, "already_confirmed");
    assert.deepEqual((await refundsOf(twice.id)).map((r) => [r.amount, r.status]), [[220000, "SUCCESS"]]);
    assert.equal(await bookingStatus(twice.id), "confirmed", "the first payment keeps the booking");

    // ---- a gateway transaction number is never accepted for two payments
    await payments.settleRefunds((await cancelFor(late, one)).refundIds);
    const clash = (await hold(two)).row;
    const clashSession = await session(clash, two);
    const clashResult = await notify(clashSession, "success", { providerTxnId: "T-1" });
    assert.equal(clashResult.status, "duplicate");
    assert.equal((await one_("select status from payments where id = $1", [clashSession.paymentId])).status, "PENDING");
    await cancelFor(clash, two);

    // ---- a crash between "paid" and "booking confirmed" is repaired by maintenance
    const crashed = (await hold(two)).row;
    const crashedSession = await session(crashed, two);
    await pg.query("update payments set status = 'SUCCESS', provider_txn_id = 'C-1', paid_at = now() - interval '5 minutes' where id = $1", [crashedSession.paymentId]);
    assert.equal(await bookingStatus(crashed.id), "pending_payment");
    const repaired = await payments.runMaintenance();
    assert.equal(repaired.settled, 1);
    assert.equal(await bookingStatus(crashed.id), "confirmed");
    assert.equal((await one_("select settlement from payments where id = $1", [crashedSession.paymentId])).settlement, "applied");

    // ---- a refund cannot exceed what was paid
    const { recordRefund } = load("src/lib/payments/refunds.ts");
    const paidPayment = await one_("select id, booking_id from payments where booking_id = $1 and status = 'SUCCESS'", [crashed.id]);
    const capped = await pg.transaction((tx) => recordRefund(tx, { paymentId: paidPayment.id, bookingId: paidPayment.booking_id, amount: 999999, kind: "guarantee", reason: "test" }));
    assert.ok(capped);
    assert.equal((await one_("select amount from refunds where id = $1", [capped])).amount, 220000, "capped at the payment amount");
    assert.equal(await pg.transaction((tx) => recordRefund(tx, { paymentId: paidPayment.id, bookingId: paidPayment.booking_id, amount: 1, kind: "guarantee", reason: "again" })), null, "nothing left to refund");
    void clockStore;
    console.log(`PASS  payment sessions, idempotent callbacks, late callbacks, refunds and recovery (${label})`);
  } finally {
    await pg.close();
  }
}

const loader = createLoader();
const { createMemoryHoldStore } = loader.load("src/lib/holds/memory.ts");
await scenarios("memory", createMemoryHoldStore());
if (process.env.REDIS_URL) {
  const store = loader.load("src/lib/holds/redis.ts").createRedisHoldStore(process.env.REDIS_URL);
  try {
    await scenarios("redis", store);
  } finally {
    await store.close();
  }
} else {
  console.log("SKIP  payment scenarios on redis: REDIS_URL is not set");
}
