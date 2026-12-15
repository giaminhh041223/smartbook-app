import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { MAX_ROOMS_PER_BOOKING, guardHoldStore, holds, lockRoomTypes, nightsBetween, roomCapacities } from "../booking";
import { dbQuery, withTransaction } from "../db";
import { addDaysISO, isValidISODate, todayISO } from "../format";
import { heldKey, nightsOf } from "../holds";
import { logEvent, notifyGuest, notifyHost } from "../guarantee/common";
import { GuaranteeError, OFFER_HOLD_SECONDS } from "../guarantee/policy";

// UC-06: the receptionist (a host of the property) books walk-in and phone guests, releases
// holds nobody is paying for, and keeps a waitlist for rooms that a paying guest is holding.

/** A walk-in is paid at the desk, so the room only needs to be held while the booking is saved. */
const DESK_HOLD_SECONDS = 120;
const MAX_ADVANCE_DAYS = 30;
const WAITLIST_PREFIX = "waitlist:";

export const waitlistHoldId = (id: string) => `${WAITLIST_PREFIX}${id}`;

async function assertOwnsHotel(client: Pick<PoolClient, "query">, hotelId: string, hostId: string) {
  const owns = await client.query("select 1 from host_properties where hotel_id = $1 and host_id = $2", [hotelId, hostId]);
  if (!owns.rows[0]) throw new GuaranteeError("hotel_not_found", 404);
}

async function hotelOfRoomType(client: Pick<PoolClient, "query">, roomTypeId: string, hostId: string) {
  const found = await client.query<{ hotel_id: string }>("select hotel_id from room_types where id = $1", [roomTypeId]);
  const hotelId = found.rows[0]?.hotel_id;
  if (!hotelId) throw new GuaranteeError("room_not_found", 404);
  await assertOwnsHotel(client, hotelId, hostId);
  return hotelId;
}

function assertStay(checkIn: string, checkOut: string) {
  if (!isValidISODate(checkIn) || !isValidISODate(checkOut) || checkOut <= checkIn) throw new GuaranteeError("invalid_dates", 400);
  const today = todayISO();
  if (checkIn < today || checkIn > addDaysISO(today, MAX_ADVANCE_DAYS)) throw new GuaranteeError("invalid_dates", 400);
  if (nightsBetween(checkIn, checkOut) > 30) throw new GuaranteeError("invalid_dates", 400);
}

export type BlockReason =
  /** UC-06 4c: paid bookings use every room on some night. */
  | "sold_out"
  /** UC-06 4a: only holds without an open payment session are in the way; the desk can release them. */
  | "releasable_holds"
  /** UC-06 4b: a guest is paying for the room; the walk-in can join the waitlist. */
  | "protected_holds";

export type Blocker = { bookingId: string; code: string | null; guestName: string | null; expiresAt: string; releasable: boolean };

/** Why a room type cannot be given to a walk-in right now, or null if it can. */
async function classifyBlock(
  client: PoolClient,
  roomTypeId: string,
  quantity: number,
  checkIn: string,
  checkOut: string,
): Promise<{ reason: BlockReason; blockers: Blocker[] } | null> {
  const capacity = (await roomCapacities(client, [roomTypeId], checkIn, checkOut)).get(roomTypeId) ?? {};
  const nights = nightsOf(checkIn, checkOut);
  if (nights.some((date) => (capacity[date] ?? 0) < quantity)) return { reason: "sold_out", blockers: [] };

  const live = (await guardHoldStore(() => holds().activeHolds(checkIn, checkOut))).filter((hold) => hold.roomTypeId === roomTypeId);
  const names = new Map<string, { code: string; guest_name: string }>();
  const bookingIds = [...new Set(live.map((hold) => hold.bookingId))].filter((id) => !id.includes(":"));
  if (bookingIds.length) {
    const rows = await client.query<{ id: string; code: string; guest_name: string }>(
      "select id, code, guest_name from bookings where id = any($1::uuid[])",
      [bookingIds],
    );
    for (const row of rows.rows) names.set(row.id, row);
  }
  // A waitlist offer or a replacement room (an id that is not a booking) is never released here.
  const releasable = (hold: (typeof live)[number]) => !hold.paymentSessionOpen && names.has(hold.bookingId);

  const heldNow = new Map<string, number>();
  const heldAfter = new Map<string, number>();
  for (const hold of live) {
    for (const date of nightsOf(hold.checkIn, hold.checkOut)) {
      const key = heldKey(roomTypeId, date);
      heldNow.set(key, (heldNow.get(key) ?? 0) + hold.quantity);
      if (!releasable(hold)) heldAfter.set(key, (heldAfter.get(key) ?? 0) + hold.quantity);
    }
  }
  const fits = (held: Map<string, number>) => nights.every((date) => (capacity[date] ?? 0) - (held.get(heldKey(roomTypeId, date)) ?? 0) >= quantity);
  if (fits(heldNow)) return null;

  const blockers = live.map((hold) => ({
    bookingId: hold.bookingId,
    code: names.get(hold.bookingId)?.code ?? null,
    guestName: names.get(hold.bookingId)?.guest_name ?? null,
    expiresAt: hold.expiresAt.toISOString(),
    releasable: releasable(hold),
  }));
  return { reason: fits(heldAfter) ? "releasable_holds" : "protected_holds", blockers };
}

export type WalkInInput = {
  hostId: string;
  roomTypeId: string;
  quantity: number;
  checkIn: string;
  checkOut: string;
  guests: number;
  guest: { name: string; phone: string; email: string | null };
  channel: "WALK_IN" | "PHONE";
  /** A waitlisted guest whose offer is being turned into a booking. */
  waitlistId?: string | null;
};

/** UC-06 steps 3-6: a booking made at the desk is confirmed at once, because the guest pays there. */
export async function createWalkInBooking(input: WalkInInput) {
  assertStay(input.checkIn, input.checkOut);
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > MAX_ROOMS_PER_BOOKING) throw new GuaranteeError("invalid_occupancy", 400);
  if (!Number.isInteger(input.guests) || input.guests < 1) throw new GuaranteeError("invalid_occupancy", 400);
  const name = input.guest.name.trim();
  const phone = input.guest.phone.trim();
  if (!name || name.length > 120 || !phone || phone.length > 30) throw new GuaranteeError("invalid_guest", 400);
  const email = input.guest.email?.trim() || null;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new GuaranteeError("invalid_guest", 400);

  const store = holds();
  const bookingId = randomUUID();
  let held = false;
  try {
    return await withTransaction(async (client) => {
      const hotelId = await hotelOfRoomType(client, input.roomTypeId, input.hostId);
      const hotel = await client.query("select 1 from hotels where id = $1 and status = 'live' for share", [hotelId]);
      if (!hotel.rows[0]) throw new GuaranteeError("hotel_not_found", 404);
      const [room] = await lockRoomTypes(client, hotelId, [input.roomTypeId]);
      if (!room) throw new GuaranteeError("room_not_found", 404);
      if (room.max_guests * input.quantity < input.guests) throw new GuaranteeError("guest_capacity_exceeded", 400);

      if (input.waitlistId) {
        const entry = await client.query<{ status: string; room_type_id: string; check_in: string; check_out: string; quantity: number }>(
          `select status, room_type_id, check_in::text as check_in, check_out::text as check_out, quantity
           from waitlist where id = $1 for update`,
          [input.waitlistId],
        );
        const row = entry.rows[0];
        if (!row || row.room_type_id !== input.roomTypeId) throw new GuaranteeError("waitlist_not_found", 404);
        if (row.status !== "OFFERED") throw new GuaranteeError("waitlist_not_offered", 409, { status: row.status });
        if (row.check_in !== input.checkIn || row.check_out !== input.checkOut || row.quantity !== input.quantity) {
          throw new GuaranteeError("waitlist_mismatch", 409);
        }
        // The room kept for this guest is handed to the booking.
        await store.release(waitlistHoldId(input.waitlistId));
      }

      const capacities = await roomCapacities(client, [room.id], input.checkIn, input.checkOut);
      const hold = await guardHoldStore(() =>
        store.holdAll({
          bookingId,
          lines: [{
            holdId: randomUUID(), roomTypeId: room.id, quantity: input.quantity,
            checkIn: input.checkIn, checkOut: input.checkOut, capacity: capacities.get(room.id) ?? {},
          }],
          ttlSeconds: DESK_HOLD_SECONDS,
        }),
      );
      if (!hold.ok) {
        const block = await classifyBlock(client, room.id, input.quantity, input.checkIn, input.checkOut);
        throw new GuaranteeError("not_available", 409, {
          reason: block?.reason ?? "sold_out",
          blockers: block?.blockers ?? [],
          date: hold.date,
          availableRooms: hold.availableRooms,
        });
      }
      held = true;

      const nights = nightsBetween(input.checkIn, input.checkOut);
      const lineTotal = Number(room.price) * nights * input.quantity;
      const taxTotal = Math.round(lineTotal * Number(room.tax_rate));
      const total = lineTotal + taxTotal;
      const code = `SB-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`;
      await client.query(
        `insert into bookings
          (id, code, user_id, hotel_id, check_in, check_out, nights, guests, rooms, room_total, tax_total, total,
           locked_price, status, guest_name, guest_email, guest_phone, source, channel, refundable, created_by)
         values ($1, $2, null, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11, 'confirmed', $12, $13, $14,
                 'frontdesk', $15, false, $16)`,
        [bookingId, code, hotelId, input.checkIn, input.checkOut, nights, input.guests, input.quantity, lineTotal, taxTotal, total,
          name, email, phone, input.channel, input.hostId],
      );
      await client.query(
        `insert into booking_items
          (booking_id, item_type, room_type_id, check_in, check_out, quantity, passengers, unit_price, line_total, tax_total, refundable, status)
         values ($1, 'ROOM', $2, $3, $4, $5, $6, $7, $8, $9, false, 'CONFIRMED')`,
        [bookingId, room.id, input.checkIn, input.checkOut, input.quantity, input.guests, Number(room.price), lineTotal, taxTotal],
      );
      await logEvent(client, bookingId, "walk_in_created", input.hostId, { channel: input.channel, total, waitlistId: input.waitlistId ?? null });
      if (input.waitlistId) {
        await client.query(
          "update waitlist set status = 'CLOSED', booking_id = $2, closed_reason = 'booked' where id = $1",
          [input.waitlistId, bookingId],
        );
      }
      return { id: bookingId, code, total, hotelId, roomName: room.name, nights };
    });
  } finally {
    // The confirmed item now counts against stock, so the short hold is not needed any more.
    if (held) await store.release(bookingId).catch(() => undefined);
  }
}

/** UC-06 4a / 4b: the desk may release a hold only if nobody has started paying for it. */
export async function releaseHold(input: { hostId: string; bookingId: string; reason?: string | null }) {
  const store = holds();
  const result = await withTransaction(async (client) => {
    const found = await client.query<{ id: string; hotel_id: string; status: string; channel: string }>(
      "select id, hotel_id, status, channel from bookings where id = $1 for update",
      [input.bookingId],
    );
    const booking = found.rows[0];
    if (!booking) throw new GuaranteeError("booking_not_found", 404);
    await assertOwnsHotel(client, booking.hotel_id, input.hostId);
    if (booking.status !== "pending_payment") throw new GuaranteeError("not_held", 409, { status: booking.status });

    const state = await guardHoldStore(() => store.checkActive(input.bookingId));
    if (state.active && state.paymentOpen) throw new GuaranteeError("hold_protected", 409);

    const reason = input.reason?.trim() || "Lễ tân giải phóng giữ chỗ";
    await client.query(
      "update bookings set status = 'expired', release_note = $2, expires_at = null where id = $1",
      [booking.id, reason],
    );
    await logEvent(client, booking.id, "hold_released", input.hostId, { reason });
    await notifyGuest(client, booking.id, "hold_released", { reason });
    return { id: booking.id, hotelId: booking.hotel_id };
  });
  await store.release(input.bookingId).catch(() => undefined);
  await processWaitlist([result.hotelId]);
  return result;
}

export async function addToWaitlist(input: {
  hostId: string;
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
  quantity: number;
  guestName: string;
  guestPhone: string;
}) {
  assertStay(input.checkIn, input.checkOut);
  const name = input.guestName.trim();
  const phone = input.guestPhone.trim();
  if (!name || !phone) throw new GuaranteeError("invalid_guest", 400);
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > MAX_ROOMS_PER_BOOKING) throw new GuaranteeError("invalid_occupancy", 400);

  return withTransaction(async (client) => {
    const hotelId = await hotelOfRoomType(client, input.roomTypeId, input.hostId);
    const [room] = await lockRoomTypes(client, hotelId, [input.roomTypeId]);
    if (!room) throw new GuaranteeError("room_not_found", 404);
    // A guest only waits for a room that is out of reach now. If it is free, book it.
    const block = await classifyBlock(client, room.id, input.quantity, input.checkIn, input.checkOut);
    if (!block) throw new GuaranteeError("room_available", 409);
    if (block.reason === "sold_out") throw new GuaranteeError("sold_out", 409);

    const next = await client.query<{ position: number }>(
      "select coalesce(max(position), 0) + 1 as position from waitlist where room_type_id = $1",
      [room.id],
    );
    const created = await client.query<{ id: string; position: number }>(
      `insert into waitlist (room_type_id, check_in, check_out, quantity, guest_name, guest_phone, position, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id, position`,
      [room.id, input.checkIn, input.checkOut, input.quantity, name, phone, next.rows[0].position, input.hostId],
    );
    return created.rows[0];
  });
}

export async function closeWaitlistEntry(input: { hostId: string; id: string; reason?: string | null }) {
  const store = holds();
  const hotelId = await withTransaction(async (client) => {
    const found = await client.query<{ room_type_id: string; status: string }>(
      "select room_type_id, status from waitlist where id = $1 for update",
      [input.id],
    );
    const row = found.rows[0];
    if (!row) throw new GuaranteeError("waitlist_not_found", 404);
    const hotel = await hotelOfRoomType(client, row.room_type_id, input.hostId);
    if (row.status === "CLOSED") throw new GuaranteeError("waitlist_closed", 409);
    await client.query("update waitlist set status = 'CLOSED', closed_reason = $2 where id = $1", [input.id, input.reason?.trim() || "closed_by_desk"]);
    return hotel;
  });
  await store.release(waitlistHoldId(input.id)).catch(() => undefined);
  await processWaitlist([hotelId]);
  return { id: input.id };
}

/**
 * UC-06 4b: when a protected hold ends, the first guest on the waitlist whose dates fit is
 * given the room for a while. Offers that lapsed are closed so the next guest can be tried.
 */
export async function processWaitlist(hotelIds?: string[]) {
  const store = holds();
  const open = await dbQuery<{ room_type_id: string }>(
    `select distinct w.room_type_id
     from waitlist w join room_types rt on rt.id = w.room_type_id
     where w.status in ('WAITING', 'OFFERED') and ($1::uuid[] is null or rt.hotel_id = any($1::uuid[]))`,
    [hotelIds ?? null],
  );
  let offered = 0;
  let closed = 0;
  for (const { room_type_id: roomTypeId } of open) {
    const offeredIds: string[] = [];
    await withTransaction(async (client) => {
      const hotel = await client.query<{ hotel_id: string }>("select hotel_id from room_types where id = $1", [roomTypeId]);
      const [room] = await lockRoomTypes(client, hotel.rows[0].hotel_id, [roomTypeId]);
      if (!room) return;
      const entries = await client.query<{ id: string; status: string; check_in: string; check_out: string; quantity: number; guest_name: string; guest_phone: string }>(
        `select id, status, check_in::text as check_in, check_out::text as check_out, quantity, guest_name, guest_phone
         from waitlist where room_type_id = $1 and status in ('WAITING', 'OFFERED') order by position for update`,
        [roomTypeId],
      );
      const today = todayISO();
      for (const entry of entries.rows) {
        if (entry.status === "OFFERED") {
          const state = await guardHoldStore(() => store.checkActive(waitlistHoldId(entry.id)));
          if (!state.active) {
            await client.query("update waitlist set status = 'CLOSED', closed_reason = 'offer_expired' where id = $1", [entry.id]);
            closed += 1;
          }
          continue;
        }
        if (entry.check_in < today) {
          await client.query("update waitlist set status = 'CLOSED', closed_reason = 'dates_passed' where id = $1", [entry.id]);
          closed += 1;
          continue;
        }
        const capacities = await roomCapacities(client, [roomTypeId], entry.check_in, entry.check_out);
        const hold = await guardHoldStore(() =>
          store.holdAll({
            bookingId: waitlistHoldId(entry.id),
            lines: [{
              holdId: randomUUID(), roomTypeId, quantity: entry.quantity,
              checkIn: entry.check_in, checkOut: entry.check_out, capacity: capacities.get(roomTypeId) ?? {},
            }],
            ttlSeconds: OFFER_HOLD_SECONDS,
          }),
        );
        if (!hold.ok) continue;
        offeredIds.push(entry.id);
        await client.query("update waitlist set status = 'OFFERED', offered_at = now() where id = $1", [entry.id]);
        await notifyHost(client, hotel.rows[0].hotel_id, null, "waitlist_offer", {
          guestName: entry.guest_name, guestPhone: entry.guest_phone, roomName: room.name,
          checkIn: entry.check_in, checkOut: entry.check_out, holdMinutes: OFFER_HOLD_SECONDS / 60,
        });
        offered += 1;
      }
    }).catch(async (error) => {
      // The offers made in a transaction that did not commit must not keep their rooms.
      for (const id of offeredIds) await store.release(waitlistHoldId(id)).catch(() => undefined);
      throw error;
    });
  }
  return { offered, closed };
}

export type FrontDeskRoom = {
  roomTypeId: string;
  name: string;
  price: number;
  maxGuests: number;
  nights: { date: string; free: number; held: number }[];
};

export type FrontDeskHold = {
  bookingId: string;
  code: string;
  guestName: string;
  status: string;
  roomTypeId: string;
  roomName: string;
  quantity: number;
  checkIn: string;
  checkOut: string;
  expiresAt: string;
  paymentOpen: boolean;
  releasable: boolean;
};

export type FrontDeskOverview = {
  hotels: { id: string; name: string }[];
  hotelId: string | null;
  from: string;
  days: number;
  rooms: FrontDeskRoom[];
  holds: FrontDeskHold[];
  waitlist: {
    id: string; roomTypeId: string; roomName: string; position: number; status: string;
    checkIn: string; checkOut: string; quantity: number; guestName: string; guestPhone: string;
    offeredAt: string | null; holdExpiresAt: string | null;
  }[];
  arrivals: { id: string; code: string; guestName: string; guestPhone: string | null; channel: string; status: string; rooms: number; checkIn: string; checkOut: string }[];
};

export async function frontDeskOverview(hostId: string, requestedHotelId: string | null, days = 7): Promise<FrontDeskOverview> {
  const hotels = await dbQuery<{ id: string; name: string }>(
    `select h.id, h.name from host_properties hp join hotels h on h.id = hp.hotel_id
     where hp.host_id = $1 and h.status = 'live' order by h.name`,
    [hostId],
  );
  const hotel = hotels.find((item) => item.id === requestedHotelId) ?? hotels[0] ?? null;
  const from = todayISO();
  const to = addDaysISO(from, days);
  const empty: FrontDeskOverview = { hotels, hotelId: hotel?.id ?? null, from, days, rooms: [], holds: [], waitlist: [], arrivals: [] };
  if (!hotel) return empty;

  const roomTypes = await dbQuery<{ id: string; name: string; price: number; max_guests: number }>(
    "select id, name, price, max_guests from room_types where hotel_id = $1 order by price, name",
    [hotel.id],
  );
  const ids = roomTypes.map((room) => room.id);
  const free = await withTransaction((client) => roomCapacities(client, ids, from, to));
  const heldMap = await guardHoldStore(() => holds().heldCounts(from, to));
  const dates = nightsOf(from, to);
  const rooms = roomTypes.map<FrontDeskRoom>((room) => ({
    roomTypeId: room.id,
    name: room.name,
    price: Number(room.price),
    maxGuests: room.max_guests,
    nights: dates.map((date) => ({ date, free: free.get(room.id)?.[date] ?? 0, held: heldMap.get(heldKey(room.id, date)) ?? 0 })),
  }));

  const names = new Map(roomTypes.map((room) => [room.id, room.name]));
  const live = (await guardHoldStore(() => holds().activeHolds(from, to))).filter((hold) => names.has(hold.roomTypeId));
  const bookingIds = [...new Set(live.map((hold) => hold.bookingId))].filter((id) => !id.includes(":"));
  const bookings = bookingIds.length
    ? await dbQuery<{ id: string; code: string; guest_name: string; status: string }>(
        "select id, code, guest_name, status from bookings where id = any($1::uuid[]) and hotel_id = $2",
        [bookingIds, hotel.id],
      )
    : [];
  const byBooking = new Map(bookings.map((row) => [row.id, row]));
  const holdRows = live
    .filter((hold) => byBooking.has(hold.bookingId))
    .map<FrontDeskHold>((hold) => {
      const booking = byBooking.get(hold.bookingId)!;
      return {
        bookingId: hold.bookingId, code: booking.code, guestName: booking.guest_name, status: booking.status,
        roomTypeId: hold.roomTypeId, roomName: names.get(hold.roomTypeId) ?? "", quantity: hold.quantity,
        checkIn: hold.checkIn, checkOut: hold.checkOut, expiresAt: hold.expiresAt.toISOString(),
        paymentOpen: hold.paymentSessionOpen, releasable: !hold.paymentSessionOpen && booking.status === "pending_payment",
      };
    })
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));

  const waitRows = await dbQuery<{
    id: string; room_type_id: string; position: number; status: string; check_in: string; check_out: string;
    quantity: number; guest_name: string; guest_phone: string; offered_at: Date | null;
  }>(
    `select id, room_type_id, position, status, check_in::text as check_in, check_out::text as check_out,
            quantity, guest_name, guest_phone, offered_at
     from waitlist where room_type_id = any($1::uuid[]) and status in ('WAITING', 'OFFERED')
     order by created_at, position`,
    [ids],
  );
  const waitlist = waitRows.map((row) => ({
    id: row.id, roomTypeId: row.room_type_id, roomName: names.get(row.room_type_id) ?? "", position: row.position,
    status: row.status, checkIn: row.check_in, checkOut: row.check_out, quantity: row.quantity,
    guestName: row.guest_name, guestPhone: row.guest_phone,
    offeredAt: row.offered_at ? new Date(row.offered_at).toISOString() : null,
    holdExpiresAt: row.offered_at ? new Date(new Date(row.offered_at).getTime() + OFFER_HOLD_SECONDS * 1000).toISOString() : null,
  }));

  const arrivals = await dbQuery<{
    id: string; code: string; guest_name: string; guest_phone: string | null; channel: string; status: string;
    rooms: number; check_in: string; check_out: string;
  }>(
    `select id, code, guest_name, guest_phone, channel, status, rooms, check_in::text as check_in, check_out::text as check_out
     from bookings
     where hotel_id = $1 and status in ('confirmed', 'partially_cancelled') and check_in between $2::date and $3::date
     order by check_in, created_at limit 50`,
    [hotel.id, from, addDaysISO(from, 1)],
  );
  return {
    ...empty,
    rooms,
    holds: holdRows,
    waitlist,
    arrivals: arrivals.map((row) => ({
      id: row.id, code: row.code, guestName: row.guest_name, guestPhone: row.guest_phone, channel: row.channel,
      status: row.status, rooms: row.rooms, checkIn: row.check_in, checkOut: row.check_out,
    })),
  };
}
