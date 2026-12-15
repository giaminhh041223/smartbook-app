// The last requirements of the report (BR-03 suggestions, BR-08 allotment, BR-10 saved guest
// details with consent, BR-12 kiosk check-in). Disposable PostgreSQL (PGlite) with the real
// migrations; no network. Run:
//   node scripts/test-requirements.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { createLoader } from "./lib/load-ts.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const day = (offset) => new Date(Date.now() + 7 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);

const migrations = new URL("../supabase/migrations/", import.meta.url);
const files = readdirSync(migrations).filter((name) => /^\d+.*\.sql$/.test(name)).sort();

const pg = new PGlite();
try {
  await pg.exec("create role anon nologin; create role authenticated nologin;");
  for (const file of files) await pg.exec(readFileSync(new URL(file, migrations), "utf8"));

  let held = new Map();
  const db = {
    dbQuery: async (sql, args) => (await pg.query(sql, args)).rows,
    withTransaction: (fn) => pg.transaction(fn),
    heldRoomsJson: async () => JSON.stringify([...held].map(([key, q]) => { const [r, d] = key.split("|"); return { r, d, q }; })),
  };
  const holds = { getHoldStore: () => ({ heldCounts: async () => held }) };
  const { load } = createLoader({ overrides: { "./db": db, "../db": db, "./holds": holds } });
  const profiles = load("src/lib/guest-profile.ts");
  const allotments = load("src/lib/allotments.ts");
  const plan = load("src/lib/alternatives-plan.ts");
  const alternatives = load("src/lib/alternatives.ts");
  const kiosk = load("src/lib/kiosk.ts");

  const q = async (sql, args) => (await pg.query(sql, args)).rows;
  const one = async (sql, args) => (await q(sql, args))[0];
  const user = async (name, role = "customer") => (await one(
    "insert into users (email, full_name, role) values ($1, $2, $3) returning id", [`${name}@example.invalid`, name, role])).id;
  const [guest, host, other] = [await user("guest"), await user("host", "host"), await user("other", "host")];

  // ---------------------------------------------------------------- BR-10 saved details
  assert.equal(await profiles.getGuestProfile(guest), null);
  await assert.rejects(profiles.saveGuestProfile(guest, { fullName: "A", email: "a@example.test" }), { code: "invalid_guest_name" });
  await assert.rejects(profiles.saveGuestProfile(guest, { fullName: "An Nguyen", email: "nope" }), { code: "invalid_email" });
  await assert.rejects(profiles.saveGuestProfile(guest, { fullName: "An Nguyen", email: "a@example.test", phone: "abc" }), { code: "invalid_phone" });
  assert.equal(await profiles.getGuestProfile(guest), null, "nothing is kept when the input is refused");
  await profiles.saveGuestProfile(guest, { fullName: "  An Nguyen ", email: "AN@Example.test", phone: "0901 234 567" });
  const saved = plain(await profiles.getGuestProfile(guest));
  assert.deepEqual([saved.fullName, saved.email, saved.phone], ["An Nguyen", "an@example.test", "0901 234 567"]);
  await profiles.saveGuestProfile(guest, { fullName: "An Nguyen", email: "an@example.test", phone: "" });
  const updated = plain(await profiles.getGuestProfile(guest));
  assert.equal(updated.phone, null);
  assert.equal(updated.consentAt, saved.consentAt, "the time of the first consent is kept");
  assert.equal(await profiles.getGuestProfile(other), null, "another account sees nothing");
  assert.equal(await profiles.deleteGuestProfile(guest), true);
  assert.equal(await profiles.getGuestProfile(guest), null, "withdrawing consent deletes the details");
  assert.equal(await profiles.deleteGuestProfile(guest), false);
  await profiles.saveGuestProfile(guest, { fullName: "An Nguyen", email: "an@example.test" });
  await q("delete from users where id = $1", [guest]);
  assert.equal((await one("select count(*)::int as n from guest_profiles")).n, 0, "deleting the account deletes the details");
  console.log("PASS  BR-10: details are saved only on request, validated, and deleted on withdrawal");

  // ---------------------------------------------------------------- fixtures: a property with two room types
  await q("insert into destinations (slug, name, region, lat, lng) values ('d', 'D', 'R', 1, 1)");
  const destination = (await one("select id from destinations")).id;
  const hotel = (await one(
    `insert into hotels (slug, name, destination_id, type, stars, rating, address, lat, lng, description, price_from, original_price_from)
     values ('h', 'H', $1, 'hotel', 3, 8, 'x', 1, 1, 'x', 100, 100) returning id`, [destination])).id;
  const property = (await one(
    "insert into host_properties (host_id, hotel_id, name, type, address, city, status) values ($1, $2, 'H', 'hotel', 'a', 'b', 'live') returning id", [host, hotel])).id;
  const room = async (name, price, stock) => {
    const id = (await one(
      `insert into room_types (hotel_id, name, size_m2, bed, price, original_price, rooms_left, max_guests, tax_rate, refundable)
       values ($1, $2, 20, 'Double', $3, $3, $4, 2, 0.1, true) returning id`, [hotel, name, price, stock])).id;
    await q("insert into host_rooms (host_property_id, name, price, inventory, room_type_id) values ($1, $2, $3, $4, $5)", [property, name, price, stock, id]);
    return id;
  };
  const standard = await room("Standard", 100000, 5);
  const deluxe = await room("Deluxe", 150000, 3);
  const guest2 = await user("guest2");
  let counter = 0;
  const book = async (roomId, checkIn, nights, quantity, status = "CONFIRMED", extra = {}) => {
    counter += 1;
    const code = extra.code ?? `BK-${String(counter).padStart(6, "0")}`;
    const checkOut = day(Number(checkIn) + nights);
    const date = day(Number(checkIn));
    const booking = (await one(
      `insert into bookings (code, user_id, hotel_id, room_type_id, check_in, check_out, nights, guests, rooms, room_total, tax_total, total, status,
                             guest_name, guest_email, channel)
       values ($1, $2, $3, $4, $5::date, $6::date, $7, 2, $8, 100000, 10000, 110000, $9, 'Khách Thử', 'g@example.test', 'ONLINE') returning id`,
      [code, guest2, hotel, roomId, date, checkOut, nights, quantity, extra.bookingStatus ?? "confirmed"])).id;
    await q(
      `insert into booking_items (booking_id, item_type, room_type_id, check_in, check_out, quantity, unit_price, line_total, tax_total, status)
       values ($1, 'ROOM', $2, $3::date, $4::date, $5, 100000, 100000, 10000, $6)`, [booking, roomId, date, checkOut, quantity, status]);
    return { id: booking, code };
  };

  // ---------------------------------------------------------------- BR-08 allotment
  const base = { userId: host, roomTypeId: standard, rooms: 3 };
  const declared = plain(await allotments.declareAllotment({ ...base, startDate: day(2), endDate: day(4), note: "  Kênh khác giữ 2 phòng " }));
  assert.equal(declared.rooms, 3);
  assert.equal(declared.note, "Kênh khác giữ 2 phòng");
  const stock = await q("select date::text as date, inventory from calendar_days where room_type_id = $1 order by date", [standard]);
  assert.deepEqual(plain(stock), [day(2), day(3), day(4)].map((date) => ({ date, inventory: 3 })), "each night of the range gets the allotment");
  assert.equal((await alternatives.getNightlyAvailability(hotel, day(2), day(5)))[standard][day(3)], 3, "search sees the allotment");
  assert.equal((await alternatives.getNightlyAvailability(hotel, day(2), day(6)))[standard][day(5)], 5, "nights outside it keep the default stock");

  const refuse = (input, code) => assert.rejects(allotments.declareAllotment({ ...base, startDate: day(6), endDate: day(7), ...input }), { code });
  await refuse({ rooms: 6 }, "allotment_exceeds_stock");
  await refuse({ rooms: -1 }, "invalid_rooms");
  await refuse({ rooms: 1.5 }, "invalid_rooms");
  await refuse({ startDate: day(-1) }, "invalid_dates");
  await refuse({ startDate: day(8), endDate: day(7) }, "invalid_dates");
  await refuse({ endDate: day(400) }, "invalid_dates");
  await refuse({ startDate: "nope" }, "invalid_dates");
  await refuse({ startDate: day(4), endDate: day(5) }, "allotment_overlap");
  await refuse({ userId: other }, "forbidden");
  await refuse({ roomTypeId: "00000000-0000-4000-8000-000000000000" }, "room_not_found");
  assert.equal((await one("select count(*)::int as n from room_allotments")).n, 1, "refused declarations leave no trace");

  await book(standard, 9, 2, 2); // 2 rooms sold on nights +9 and +10
  await assert.rejects(allotments.declareAllotment({ ...base, startDate: day(8), endDate: day(11), rooms: 1 }), { code: "allotment_below_booked" });
  const below = await allotments.declareAllotment({ ...base, startDate: day(8), endDate: day(11), rooms: 2 }).then(() => null, (e) => e);
  assert.equal(below, null, "an allotment equal to what is sold is accepted");
  await allotments.cancelAllotment({ userId: host, allotmentId: (await one("select id from room_allotments where start_date = $1::date", [day(8)])).id });
  held = new Map([[`${standard}|${day(13)}`, 2]]);
  const heldRefused = await allotments.declareAllotment({ ...base, startDate: day(12), endDate: day(14), rooms: 1 }).then(() => null, (e) => e);
  assert.equal(heldRefused.code, "allotment_below_booked", "rooms being held count as sold");
  assert.equal(heldRefused.details.date, day(13));
  held = new Map();
  assert.equal((await alternatives.getNightlyAvailability(hotel, day(9), day(11)))[standard][day(9)], 3, "default stock less the two sold");

  await assert.rejects(allotments.cancelAllotment({ userId: other, allotmentId: declared.id }), { code: "forbidden" });
  await assert.rejects(allotments.cancelAllotment({ userId: host, allotmentId: "00000000-0000-4000-8000-000000000000" }), { code: "allotment_not_found" });
  const listed = plain(await allotments.listAllotments([standard, deluxe]));
  assert.equal(listed.length, 1);
  assert.equal(listed[0].roomName, "Standard");
  assert.deepEqual(plain(await allotments.cancelAllotment({ userId: host, allotmentId: declared.id })), { id: declared.id, already: false });
  assert.deepEqual(plain(await allotments.cancelAllotment({ userId: host, allotmentId: declared.id })), { id: declared.id, already: true });
  assert.equal((await one("select count(*)::int as n from calendar_days where room_type_id = $1 and inventory is not null", [standard])).n, 0, "cancelling hands the nights back");
  assert.equal((await allotments.listAllotments([standard])).length, 0);
  console.log("PASS  BR-08: an allotment sets the stock of each night, cannot undercut sales, and can be cancelled");

  // ---------------------------------------------------------------- BR-03 suggestions
  const rooms = [
    { id: standard, name: "Standard", price: 100000, maxGuests: 2, roomsLeft: 5, taxRate: 0.1 },
    { id: deluxe, name: "Deluxe", price: 150000, maxGuests: 2, roomsLeft: 3, taxRate: 0.1 },
  ];
  const query = (checkin, checkout, rest = {}) => ({ checkin, checkout, adults: 2, children: 0, rooms: 1, ...rest });
  // Standard is sold out on nights +20..+21; Deluxe on +20 only.
  const nightly = { [standard]: {}, [deluxe]: {} };
  for (let offset = 10; offset <= 40; offset += 1) {
    nightly[standard][day(offset)] = offset === 20 || offset === 21 ? 0 : 2;
    nightly[deluxe][day(offset)] = offset === 20 ? 0 : 2;
  }
  const wish = { [standard]: 1 };
  const { selectionIssue } = load("src/lib/room-selection.ts");
  const suggested = plain(plan.suggestDates({
    nightly, checkin: day(20), checkout: day(22), today: day(0),
    ok: (avail) => selectionIssue(rooms, wish, query(day(20), day(22)), avail) === null,
  }));
  assert.deepEqual(suggested.map((s) => s.shift), [2, -2, 3], "two nights: +1 and -1 touch the sold-out nights; nearest first, later first");
  assert.deepEqual(suggested[0], { checkin: day(22), checkout: day(24), shift: 2 });
  const early = plain(plan.suggestDates({
    nightly, checkin: day(11), checkout: day(12), today: day(10), ok: () => true, limit: 5,
  }));
  assert.ok(early.every((s) => s.checkin >= day(10)), "a date in the past is never offered");
  assert.deepEqual(plain(plan.suggestDates({ nightly, checkin: day(20), checkout: day(22), today: day(0), ok: () => false })), []);
  assert.deepEqual(plain(plan.minFree(nightly, day(19), day(22))), { [standard]: 0, [deluxe]: 0 });
  const avail = plan.minFree(nightly, day(20), day(21));
  const swaps = plain(plan.suggestRooms({ rooms, selection: wish, query: query(day(20), day(21)), availability: avail }));
  assert.deepEqual(swaps, [], "Deluxe is also sold out on the first night, so nothing to swap to");
  const avail2 = plan.minFree(nightly, day(21), day(22));
  const swaps2 = plain(plan.suggestRooms({ rooms, selection: wish, query: query(day(21), day(22)), availability: avail2 }));
  assert.deepEqual(swaps2.map((s) => s.name), ["Deluxe"], "another room type with stock is suggested");
  assert.deepEqual(plain(plan.suggestRooms({ rooms, selection: { [standard]: 2 }, query: query(day(21), day(22), { adults: 5 }), availability: avail2 })), [], "a room that cannot take the party is not suggested");
  const around = await alternatives.nightlyAround(hotel, day(9), day(11));
  assert.ok(around[standard][day(2)] === undefined || around[standard][day(2)] >= 0);
  assert.ok(Object.keys(around[standard]).length >= 14, "the nights around the stay are loaded");
  console.log("PASS  BR-03: other dates (nearest first, never past) and other room types are suggested");

  // ---------------------------------------------------------------- BR-12 kiosk
  const stayNow = await book(deluxe, 0, 2, 1, "CONFIRMED", { code: "SB-KIOSK-0001" });
  const tomorrow = await book(deluxe, 1, 1, 1, "CONFIRMED", { code: "SB-KIOSK-0002" });
  const over = await book(deluxe, -3, 1, 1, "CONFIRMED", { code: "SB-KIOSK-0003" });
  await book(deluxe, 0, 1, 1, "CANCELLED", { code: "SB-KIOSK-0004", bookingStatus: "cancelled" });
  await book(deluxe, 0, 1, 1, "PENDING", { code: "SB-KIOSK-0005", bookingStatus: "pending_payment" });
  // A booking of a property this host does not manage.
  const stranger = (await one(
    `insert into hotels (slug, name, destination_id, type, stars, rating, address, lat, lng, description, price_from, original_price_from)
     values ('x', 'X', $1, 'hotel', 3, 8, 'x', 1, 1, 'x', 100, 100) returning id`, [destination])).id;
  await q(
    `insert into bookings (code, user_id, hotel_id, room_type_id, check_in, check_out, nights, guests, rooms, room_total, tax_total, total, status, guest_name, guest_email)
     values ('SB-KIOSK-0006', $1, $2, null, $3::date, $4::date, 1, 1, 1, 1, 0, 1, 'confirmed', 'Khác', 'k@example.test')`, [guest2, stranger, day(0), day(1)]);

  // A ride with a driver for the first booking.
  const partner = "00000000-0000-4000-8000-0000000000a1";
  const vehicle = (await one("select id from vehicles where partner_id = $1 order by plate_number limit 1", [partner]));
  const driver = (await one("select id, name from drivers where partner_id = $1 order by phone limit 1", [partner]));
  const pickup = new Date(Date.now() + 5 * 3_600_000).toISOString();
  const rideItem = (await one(
    `insert into booking_items (booking_id, item_type, pickup_time, quantity, unit_price, line_total, status)
     values ($1, 'RIDE', $2, 1, 300000, 300000, 'CONFIRMED') returning id`, [stayNow.id, pickup])).id;
  await q(
    `insert into trips (item_id, partner_id, vehicle_id, driver_id, pickup_time, response_deadline, status)
     values ($1, $2, $3, $4, $5, $5, 'ASSIGNED')`, [rideItem, partner, vehicle.id, driver.id, pickup]);

  const fail = (code, expected, extra) => assert.rejects(kiosk.kioskCheckIn({ hostId: host, code, ...extra }), { code: expected });
  await fail("", "invalid_code");
  await fail("a b", "invalid_code");
  await fail("SB-NOPE-0000", "booking_not_found");
  await fail("SB-KIOSK-0006", "booking_not_found");
  await assert.rejects(kiosk.kioskCheckIn({ hostId: other, code: "SB-KIOSK-0001" }), { code: "booking_not_found" });
  await fail("SB-KIOSK-0004", "booking_not_active");
  await fail("SB-KIOSK-0005", "booking_not_active");
  await fail("SB-KIOSK-0002", "too_early");
  await fail("SB-KIOSK-0003", "stay_over");
  assert.equal((await one("select count(*)::int as n from bookings where checked_in_at is not null")).n, 0, "refused check-ins change nothing");

  const first = plain(await kiosk.kioskCheckIn({ hostId: host, code: " sb-kiosk-0001 " }));
  assert.equal(first.alreadyCheckedIn, false);
  assert.equal(first.guestName, "Khách Thử");
  assert.deepEqual([first.rooms[0].name, first.rooms[0].quantity], ["Deluxe", 1]);
  assert.equal(first.rides.length, 1);
  assert.deepEqual([first.rides[0].driverName, first.rides[0].plateNumber], [driver.name, (await one("select plate_number from vehicles where id = $1", [vehicle.id])).plate_number]);
  assert.equal(new Date(first.rides[0].pickupTime).toISOString(), pickup, "the guest sees the pickup time");
  const again = plain(await kiosk.kioskCheckIn({ hostId: host, code: "SB-KIOSK-0001" }));
  assert.equal(again.alreadyCheckedIn, true);
  assert.equal(again.checkedInAt, first.checkedInAt, "checking in twice keeps the first time");
  const stamped = await one("select checked_in_via from bookings where id = $1", [stayNow.id]);
  assert.equal(stamped.checked_in_via, "KIOSK");
  assert.equal((await one("select count(*)::int as n from booking_events where booking_id = $1 and event_type = 'checked_in'", [stayNow.id])).n, 1, "one event, not two");
  const later = plain(await kiosk.kioskCheckIn({ hostId: host, code: "SB-KIOSK-0002", now: new Date(`${day(1)}T05:00:00Z`) }));
  assert.equal(later.alreadyCheckedIn, false, "the clock decides whether it is the day of arrival");
  void tomorrow; void over;
  console.log("PASS  BR-12: the kiosk checks the guest in once, shows the room and the pickup, and refuses other codes");
  console.log("\nRequirements suite passed.");
} finally {
  await pg.close().catch(() => undefined);
}
