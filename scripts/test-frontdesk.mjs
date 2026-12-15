// Front desk (report UC-06): walk-in and phone bookings, releasing holds nobody is paying
// for, and the waitlist for rooms held by a guest who is paying. Disposable PostgreSQL
// (PGlite) with the real migrations; no network. Run:
//   node scripts/test-frontdesk.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { createLoader } from "./lib/load-ts.mjs";

const MIN = 60_000;
const plain = (value) => JSON.parse(JSON.stringify(value));
const day = (offset) => new Date(Date.now() + 7 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);

const migrations = new URL("../supabase/migrations/", import.meta.url);
const files = readdirSync(migrations).filter((name) => /^\d+.*\.sql$/.test(name)).sort();

const pg = new PGlite();
try {
  await pg.exec("create role anon nologin; create role authenticated nologin;");
  for (const file of files) await pg.exec(readFileSync(new URL(file, migrations), "utf8"));

  const secret = "test-secret";
  const base = createLoader();
  const { createMemoryHoldStore } = base.load("src/lib/holds/memory.ts");
  let skew = 0; // moves the hold clock forward without waiting
  const store = createMemoryHoldStore(() => Date.now() + skew);
  const { createMockGateway } = base.load("src/lib/payments/mock.ts");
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
  const desk = load("src/lib/frontdesk/index.ts");

  const q = async (sql, args) => (await pg.query(sql, args)).rows;
  const one = async (sql, args) => (await q(sql, args))[0];

  await pg.exec("insert into destinations (slug, name, region, lat, lng) values ('dn', 'Đà Nẵng', 'R', 1, 1);");
  const dnId = (await one("select id from destinations")).id;
  const user = async (name, role = "customer") => (await one(
    "insert into users (email, full_name, role) values ($1, $2, $3) returning id", [`${name}@example.invalid`, name, role])).id;
  const [guest, hostA, hostB] = [await user("guest"), await user("host-a", "host"), await user("host-b", "host")];
  const hotel = (await one(
    `insert into hotels (slug, name, destination_id, type, stars, rating, address, lat, lng, description, price_from, original_price_from)
     values ('h', 'Hotel', $1, 'hotel', 3, 8, 'x', 1, 1, 'x', 100, 100) returning id`, [dnId])).id;
  const mkRoom = async (name, left, guests = 2) => (await one(
    `insert into room_types (hotel_id, name, size_m2, bed, price, original_price, rooms_left, max_guests, tax_rate, refundable)
     values ($1, $2, 20, 'Double', 100000, 100000, $3, $4, 0.1, true) returning id`, [hotel, name, left, guests])).id;
  const single = await mkRoom("Single", 1);
  const twin = await mkRoom("Twin", 2);
  await q("insert into host_properties (host_id, hotel_id, name, type, address, city, status) values ($1, $2, 'H', 'hotel', 'a', 'b', 'live')", [hostA, hotel]);

  const guestDetails = { name: "Online Guest", email: "g@example.invalid", phone: null, requests: null, arrivalTime: null };
  const onlineBooking = async (roomTypeId, checkIn, checkOut) => (await booking.createHeldBooking({
    userId: guest, hotelId: hotel, rooms: [{ roomTypeId, quantity: 1 }], rides: [], checkIn, checkOut, guests: 2, guest: guestDetails, idempotencyKey: null,
  })).row;
  const startPayment = (row) => payments.createPaymentSession({ bookingId: row.id, userId: guest, ip: "1.2.3.4" });
  const guestOf = (name = "Walk In", extra = {}) => ({ name, phone: "0900000000", email: null, ...extra });
  const walkIn = (roomTypeId, checkIn, checkOut, over = {}) => desk.createWalkInBooking({
    hostId: hostA, roomTypeId, quantity: 1, checkIn, checkOut, guests: 2, guest: guestOf(), channel: "WALK_IN", ...over,
  });
  const free = async (roomTypeId, date) => (await booking.roomCapacities({ query: (s, a) => pg.query(s, a) }, [roomTypeId], date, day(+1 + (date === day(0) ? 0 : 1)))).get(roomTypeId)[date];

  // ---------------------------------------------------------------- walk-in booking
  await assert.rejects(walkIn(single, day(-1), day(1)), { code: "invalid_dates" }, "a booking at the desk starts today or later");
  await assert.rejects(walkIn(single, day(1), day(1)), { code: "invalid_dates" });
  await assert.rejects(walkIn(single, day(0), day(1), { guest: guestOf("", { phone: "" }) }), { code: "invalid_guest" });
  await assert.rejects(walkIn(single, day(0), day(1), { guest: guestOf("A", { email: "nope" }) }), { code: "invalid_guest" });
  await assert.rejects(walkIn(single, day(0), day(1), { guests: 3 }), { code: "guest_capacity_exceeded" });
  await assert.rejects(walkIn(single, day(0), day(1), { hostId: hostB }), { code: "hotel_not_found" }, "only the property's host books at its desk");
  await assert.rejects(walkIn(single, day(0), day(1), { quantity: 0 }), { code: "invalid_occupancy" });
  assert.equal((await one("select count(*)::int as n from bookings")).n, 0, "a refused request saves nothing");

  const first = await walkIn(twin, day(0), day(2), { channel: "PHONE", guest: guestOf("Phone Guest", { email: "p@example.invalid" }) });
  const saved = await one("select status, channel, user_id, created_by, source, total, guest_email, refundable from bookings where id = $1", [first.id]);
  assert.deepEqual(plain(saved), { status: "confirmed", channel: "PHONE", user_id: null, created_by: hostA, source: "frontdesk", total: 220000, guest_email: "p@example.invalid", refundable: false });
  assert.deepEqual((await q("select item_type, status, line_total, tax_total from booking_items where booking_id = $1", [first.id])).map(plain), [{ item_type: "ROOM", status: "CONFIRMED", line_total: 200000, tax_total: 20000 }]);
  assert.equal((await store.checkActive(first.id)).active, false, "the short hold is dropped once the booking is saved");
  assert.equal(await free(twin, day(0)), 1, "the room is taken at once");
  const noEmail = await walkIn(twin, day(0), day(1));
  assert.equal((await one("select guest_email from bookings where id = $1", [noEmail.id])).guest_email, null, "a walk-in needs no email address");
  assert.equal(await free(twin, day(0)), 0);
  assert.equal((await q("select 1 from payments where booking_id = $1", [first.id])).length, 0, "the desk takes the money, not the gateway");
  console.log("PASS  walk-in and phone bookings are confirmed at once, with or without an email");

  // ---------------------------------------------------------------- UC-06 4c sold out
  const soldOut = await walkIn(twin, day(0), day(1)).catch((error) => error);
  assert.equal(soldOut.code, "not_available");
  assert.equal(soldOut.details.reason, "sold_out");
  await assert.rejects(desk.addToWaitlist({ hostId: hostA, roomTypeId: twin, checkIn: day(0), checkOut: day(1), quantity: 1, guestName: "W", guestPhone: "1" }), { code: "sold_out" }, "no waiting for rooms that are sold, only for rooms that are held");
  console.log("PASS  4c: a sold-out room is reported as sold out");

  // ---------------------------------------------------------------- UC-06 4a release an unpaid hold
  const unpaid = await onlineBooking(single, day(3), day(5));
  assert.equal((await store.checkActive(unpaid.id)).active, true);
  const blocked = await walkIn(single, day(3), day(5)).catch((error) => error);
  assert.equal(blocked.details.reason, "releasable_holds");
  assert.deepEqual(plain(blocked.details.blockers.map((b) => [b.bookingId, b.releasable, b.code])), [[unpaid.id, true, unpaid.code]]);
  await assert.rejects(desk.releaseHold({ hostId: hostB, bookingId: unpaid.id }), { code: "hotel_not_found" }, "another property's desk cannot release it");
  await assert.rejects(desk.releaseHold({ hostId: hostA, bookingId: first.id }), { code: "not_held" }, "a confirmed booking is not a hold");
  const released = await desk.releaseHold({ hostId: hostA, bookingId: unpaid.id, reason: "Khách không thanh toán" });
  assert.equal(released.id, unpaid.id);
  const releasedRow = await one("select status, release_note, expires_at from bookings where id = $1", [unpaid.id]);
  assert.deepEqual([releasedRow.status, releasedRow.release_note, releasedRow.expires_at], ["expired", "Khách không thanh toán", null]);
  assert.equal((await store.checkActive(unpaid.id)).active, false);
  assert.ok(await one("select 1 from booking_events where booking_id = $1 and event_type = 'hold_released'", [unpaid.id]));
  assert.ok(await one("select 1 from notification_outbox where booking_id = $1 and template = 'hold_released'", [unpaid.id]), "the guest is told");
  const afterRelease = await walkIn(single, day(3), day(5));
  assert.equal(afterRelease.nights, 2);
  await assert.rejects(startPayment(unpaid), { code: "not_payable" }, "the guest can no longer pay for a released hold");
  console.log("PASS  4a: a hold with no payment session is released and the walk-in gets the room");
  await booking.cancelBookingItems({ bookingId: afterRelease.id, user: { id: hostA, role: "host" }, reason: null });

  // ---------------------------------------------------------------- UC-06 4b protected hold, waitlist
  const paying = await onlineBooking(single, day(3), day(5));
  await startPayment(paying);
  assert.equal((await store.checkActive(paying.id)).paymentOpen, true);
  const protectedBlock = await walkIn(single, day(3), day(5)).catch((error) => error);
  assert.equal(protectedBlock.details.reason, "protected_holds");
  assert.equal(protectedBlock.details.blockers[0].releasable, false);
  await assert.rejects(desk.releaseHold({ hostId: hostA, bookingId: paying.id }), { code: "hold_protected" }, "a hold with an open payment session cannot be released");
  assert.equal((await store.checkActive(paying.id)).active, true);
  assert.equal(await one("select status from bookings where id = $1", [paying.id]).then((r) => r.status), "pending_payment");
  await assert.rejects(desk.addToWaitlist({ hostId: hostA, roomTypeId: single, checkIn: day(10), checkOut: day(11), quantity: 1, guestName: "W", guestPhone: "1" }), { code: "room_available" }, "a free room is booked, not waited for");
  await assert.rejects(desk.addToWaitlist({ hostId: hostB, roomTypeId: single, checkIn: day(3), checkOut: day(5), quantity: 1, guestName: "W", guestPhone: "1" }), { code: "hotel_not_found" });
  await assert.rejects(desk.addToWaitlist({ hostId: hostA, roomTypeId: single, checkIn: day(3), checkOut: day(5), quantity: 1, guestName: "W", guestPhone: " " }), { code: "invalid_guest" });
  const w1 = await desk.addToWaitlist({ hostId: hostA, roomTypeId: single, checkIn: day(3), checkOut: day(5), quantity: 1, guestName: "First", guestPhone: "0901" });
  const w2 = await desk.addToWaitlist({ hostId: hostA, roomTypeId: single, checkIn: day(3), checkOut: day(5), quantity: 1, guestName: "Second", guestPhone: "0902" });
  assert.deepEqual([w1.position, w2.position], [1, 2], "first come, first served");
  assert.deepEqual(plain(await desk.processWaitlist()), { offered: 0, closed: 0 }, "nothing is offered while the payment holds the room");
  console.log("PASS  4b: a hold being paid for cannot be released; the guest joins the waitlist in order");

  // the paying guest's hold lapses: the first waiting guest gets the room
  skew = 25 * MIN;
  assert.equal((await store.checkActive(paying.id)).active, false);
  assert.equal(await booking.expireBooking(paying.id), true);
  const offerRun = await desk.processWaitlist();
  assert.deepEqual(plain(offerRun), { offered: 1, closed: 0 });
  assert.deepEqual((await q("select guest_name, status from waitlist order by position")).map((r) => `${r.guest_name}:${r.status}`), ["First:OFFERED", "Second:WAITING"]);
  assert.ok(await one("select 1 from notification_outbox where template = 'waitlist_offer' and recipient = 'host-a@example.invalid'"), "the desk is told to call the guest");
  assert.equal((await store.checkActive(`waitlist:${w1.id}`)).active, true, "the room is held for the waiting guest");
  const stranger = await walkIn(single, day(3), day(5)).catch((error) => error);
  assert.equal(stranger.details.reason, "protected_holds", "the offered room is not given to anyone else");
  assert.equal((await desk.processWaitlist()).offered, 0, "a second run offers nothing more");
  await assert.rejects(walkIn(single, day(3), day(5), { waitlistId: w2.id }), { code: "waitlist_not_offered" });
  await assert.rejects(walkIn(single, day(3), day(6), { waitlistId: w1.id }), { code: "waitlist_mismatch" });
  const fromList = await walkIn(single, day(3), day(5), { waitlistId: w1.id, guest: guestOf("First", { phone: "0901" }) });
  assert.equal((await one("select status, booking_id, closed_reason from waitlist where id = $1", [w1.id])).booking_id, fromList.id);
  assert.equal((await one("select status from waitlist where id = $1", [w1.id])).status, "CLOSED");
  assert.equal((await store.checkActive(`waitlist:${w1.id}`)).active, false);
  console.log("PASS  4b: when the hold ends the first waiting guest is offered the room and books it");

  // the second guest is offered after the booking is cancelled; an offer that lapses is closed
  assert.deepEqual(plain(await desk.processWaitlist()), { offered: 0, closed: 0 }, "the room is sold again, so the second guest keeps waiting");
  await assert.rejects(booking.cancelBookingItems({ bookingId: fromList.id, user: { id: hostB, role: "host" }, reason: null }), { code: "forbidden" }, "another property's host cannot cancel a desk booking");
  await assert.rejects(booking.cancelBookingItems({ bookingId: fromList.id, user: { id: guest, role: "customer" }, reason: null }), { code: "forbidden" });
  const cancelled = await booking.cancelBookingItems({ bookingId: fromList.id, user: { id: hostA, role: "host" }, reason: "Khách đổi ý" });
  assert.deepEqual([cancelled.status, cancelled.refund_total, cancelled.refundIds.length], ["cancelled", 0, 0], "no gateway refund for money taken at the desk");
  assert.deepEqual(plain(await payments.runMaintenance().then((r) => [r.waitlistOffered, r.waitlistClosed])), [1, 0], "the maintenance run offers the freed room");
  assert.equal((await one("select status from waitlist where id = $1", [w2.id])).status, "OFFERED");
  skew += 31 * MIN;
  assert.deepEqual(plain(await desk.processWaitlist()), { offered: 0, closed: 1 }, "an offer nobody took is closed");
  assert.equal((await one("select closed_reason from waitlist where id = $1", [w2.id])).closed_reason, "offer_expired");
  console.log("PASS  4b: a cancelled desk booking frees the room for the next guest; lapsed offers close");

  // removing a waiting guest releases the room kept for them
  const w3 = await desk.addToWaitlist({ hostId: hostA, roomTypeId: single, checkIn: day(3), checkOut: day(5), quantity: 1, guestName: "Third", guestPhone: "0903" }).catch((error) => error);
  assert.equal(w3.code, "room_available", "the room is free again, so there is nothing to wait for");
  const hold = await walkIn(single, day(8), day(9)); // fill the room, then wait for it
  const w4 = await desk.addToWaitlist({ hostId: hostA, roomTypeId: single, checkIn: day(8), checkOut: day(9), quantity: 1, guestName: "Fourth", guestPhone: "0904" }).catch((error) => error);
  assert.equal(w4.code, "sold_out");
  assert.ok(hold.id);
  skew = 0;
  const heldRoom = await onlineBooking(twin, day(15), day(16));
  await startPayment(heldRoom);
  const heldTwin = await onlineBooking(twin, day(15), day(16));
  await startPayment(heldTwin);
  const w5 = await desk.addToWaitlist({ hostId: hostA, roomTypeId: twin, checkIn: day(15), checkOut: day(16), quantity: 1, guestName: "Fifth", guestPhone: "0905" });
  skew += 25 * MIN;
  await booking.expireBooking(heldRoom.id);
  await desk.processWaitlist();
  assert.equal((await one("select status from waitlist where id = $1", [w5.id])).status, "OFFERED");
  await assert.rejects(desk.closeWaitlistEntry({ hostId: hostB, id: w5.id }), { code: "hotel_not_found" });
  await desk.closeWaitlistEntry({ hostId: hostA, id: w5.id, reason: "Khách không cần nữa" });
  assert.equal((await store.checkActive(`waitlist:${w5.id}`)).active, false, "the kept room is released");
  await assert.rejects(desk.closeWaitlistEntry({ hostId: hostA, id: w5.id }), { code: "waitlist_closed" });
  console.log("PASS  closing a waiting guest releases the room kept for them");

  // ---------------------------------------------------------------- overview
  const overview = await desk.frontDeskOverview(hostA, null, 7);
  assert.equal(overview.hotelId, hotel);
  assert.deepEqual(overview.rooms.map((r) => r.name).sort(), ["Single", "Twin"]);
  assert.equal(overview.rooms.find((r) => r.name === "Single").nights.length, 7);
  assert.ok(overview.arrivals.some((a) => a.id === first.id), "today's desk bookings show as arrivals");
  assert.equal((await desk.frontDeskOverview(hostB, null)).hotelId, null, "another host sees nothing of this property");
  assert.ok(Array.isArray(overview.holds) && Array.isArray(overview.waitlist));
  console.log("\nFront desk suite passed.");
} finally {
  await pg.close();
}
