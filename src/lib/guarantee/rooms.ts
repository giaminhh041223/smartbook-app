import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { guardHoldStore, holds, lockRoomTypes, roomCapacities } from "../booking";
import { withTransaction } from "../db";
import { todayISO } from "../format";
import { heldKey, nightsOf } from "../holds";
import { GuaranteeError, compensationFor, doubleBookingBearer } from "./policy";
import { type Tx, audit, closeItem, logEvent, notifyGuest, notifyHost, recordIncidentMoney, settleBookingStatus } from "./common";

// UC-12: a confirmed room that the property cannot give because it sold it elsewhere. The guest
// gets a comparable or better room nearby for the same dates, or a full refund with compensation.
// The guarantee fund pays the first time at a property; from the second time the property pays.

type RoomItemFacts = {
  incident_id: string;
  status: string;
  offered_room_type_id: string | null;
  details: Record<string, unknown>;
  booking_id: string;
  booking_user_id: string | null;
  booking_status: string;
  hotel_id: string;
  guests: number;
  check_in: string;
  check_out: string;
  item_id: string;
  room_type_id: string;
  quantity: number;
  passengers: number | null;
  unit_price: number;
  line_total: number;
  tax_total: number;
  refundable: boolean;
  item_status: string;
};

async function lockIncident(client: Tx, incidentId: string) {
  const found = await client.query<RoomItemFacts>(
    `select n.id as incident_id, n.status, n.offered_room_type_id, n.details,
            b.id as booking_id, b.user_id as booking_user_id, b.status as booking_status, b.hotel_id,
            b.guests, b.check_in::text as check_in, b.check_out::text as check_out,
            i.id as item_id, i.room_type_id, i.quantity, i.passengers, i.unit_price, i.line_total,
            i.tax_total, i.refundable, i.status as item_status
     from incidents n
     join bookings b on b.id = n.booking_id
     join booking_items i on i.id = n.item_id
     where n.id = $1 and n.kind = 'DOUBLE_BOOKED'
     for update of n`,
    [incidentId],
  );
  return found.rows[0] ?? null;
}

/**
 * UC-12 step 1 (and 1a): the host reports that the room of a confirmed booking is not available,
 * or the guest reports it at check-in. A booking with several rooms names the one that is gone.
 */
export async function reportDoubleBooked(input: {
  bookingId: string;
  actor: { id: string; role: string };
  itemId?: string | null;
  note?: string | null;
}) {
  return withTransaction(async (client) => {
    const found = await client.query<{ id: string; status: string; user_id: string | null; hotel_id: string; check_in: string; check_out: string }>(
      `select id, status, user_id, hotel_id, check_in::text as check_in, check_out::text as check_out
       from bookings where id = $1 for update`,
      [input.bookingId],
    );
    const booking = found.rows[0];
    if (!booking) throw new GuaranteeError("booking_not_found", 404);

    if (input.actor.role === "host") {
      const owns = await client.query("select 1 from host_properties where hotel_id = $1 and host_id = $2", [booking.hotel_id, input.actor.id]);
      if (!owns.rows[0]) throw new GuaranteeError("booking_not_found", 404);
    } else {
      if (booking.user_id !== input.actor.id) throw new GuaranteeError("booking_not_found", 404);
      // A guest finds out at check-in, not before.
      const today = todayISO();
      if (booking.check_in > today || booking.check_out <= today) throw new GuaranteeError("not_at_check_in", 409, { checkIn: booking.check_in });
    }
    if (booking.status !== "confirmed" && booking.status !== "partially_cancelled") {
      throw new GuaranteeError("booking_not_active", 409, { status: booking.status });
    }

    const items = await client.query<{ id: string }>(
      `select id from booking_items where booking_id = $1 and item_type = 'ROOM' and status = 'CONFIRMED' order by created_at, id`,
      [booking.id],
    );
    let itemId = input.itemId ?? null;
    if (itemId) {
      if (!items.rows.some((row) => row.id === itemId)) throw new GuaranteeError("item_not_found", 404);
    } else if (items.rows.length === 1) {
      itemId = items.rows[0].id;
    } else {
      throw new GuaranteeError(items.rows.length ? "item_required" : "no_room_item", 400);
    }

    const open = await client.query<{ id: string }>(
      "select id from incidents where item_id = $1 and kind = 'DOUBLE_BOOKED' and status in ('OPEN', 'VERIFIED')",
      [itemId],
    );
    if (open.rows[0]) return { id: open.rows[0].id, created: false };

    const created = await client.query<{ id: string }>(
      `insert into incidents (kind, type, booking_id, item_id, hotel_id, reported_by, details)
       values ('DOUBLE_BOOKED', 'DOUBLE_BOOKED', $1, $2, $3, $4, $5::jsonb) returning id`,
      [booking.id, itemId, booking.hotel_id, input.actor.id, JSON.stringify({ reporter: input.actor.role, note: input.note ?? null })],
    );
    await logEvent(client, booking.id, "incident_opened", input.actor.id, { incidentId: created.rows[0].id, type: "DOUBLE_BOOKED" });
    return { id: created.rows[0].id, created: true };
  });
}

export type RoomAlternative = {
  roomTypeId: string;
  roomName: string;
  hotelId: string;
  hotelName: string;
  stars: number;
  distanceKm: number;
  pricePerNight: number;
  total: number;
  /** What the guarantee pays on top of the price the guest already paid. */
  difference: number;
};

type Candidate = {
  id: string;
  name: string;
  price: number;
  tax_rate: string;
  max_guests: number;
  hotel_id: string;
  hotel_name: string;
  stars: number;
  km: number;
};

async function candidatesFor(client: PoolClient, facts: RoomItemFacts, onlyRoomTypeId?: string): Promise<RoomAlternative[]> {
  const origin = await client.query<{ destination_id: string; stars: number; lat: number; lng: number }>(
    "select destination_id, stars, lat, lng from hotels where id = $1",
    [facts.hotel_id],
  );
  const home = origin.rows[0];
  // With another room of the same booking still at this property, the booking stays there.
  const others = await client.query<{ count: number }>(
    `select count(*)::int as count from booking_items
     where booking_id = $1 and item_type = 'ROOM' and status = 'CONFIRMED' and id <> $2`,
    [facts.booking_id, facts.item_id],
  );
  const sameHotelOnly = (others.rows[0]?.count ?? 0) > 0;

  const rows = await client.query<Candidate>(
    `select rt.id, rt.name, rt.price, rt.tax_rate, rt.max_guests, h.id as hotel_id, h.name as hotel_name, h.stars,
            round((111 * sqrt(power(h.lat - $1::float8, 2) + power(h.lng - $2::float8, 2)))::numeric, 1)::float8 as km
     from room_types rt join hotels h on h.id = rt.hotel_id
     where h.status = 'live' and h.destination_id = $3 and h.stars >= $4
       and rt.id <> $5 and rt.max_guests * $6::int >= $7::int
       and ($8::boolean is false or h.id = $9)
       and ($10::uuid is null or rt.id = $10)
     order by km, rt.price, rt.id
     limit 40`,
    [home.lat, home.lng, home.destination_id, home.stars, facts.room_type_id, facts.quantity, facts.guests,
      sameHotelOnly, facts.hotel_id, onlyRoomTypeId ?? null],
  );
  if (!rows.rows.length) return [];

  const ids = rows.rows.map((row) => row.id);
  const capacities = await roomCapacities(client, ids, facts.check_in, facts.check_out);
  const held = await guardHoldStore(() => holds().heldCounts(facts.check_in, facts.check_out));
  const nights = nightsOf(facts.check_in, facts.check_out);
  const paid = facts.line_total + facts.tax_total;

  const out: RoomAlternative[] = [];
  for (const row of rows.rows) {
    const free = capacities.get(row.id) ?? {};
    const fits = nights.every((date) => (free[date] ?? 0) - (held.get(heldKey(row.id, date)) ?? 0) >= facts.quantity);
    if (!fits) continue;
    const base = Number(row.price) * nights.length * facts.quantity;
    const total = base + Math.round(base * Number(row.tax_rate));
    out.push({
      roomTypeId: row.id,
      roomName: row.name,
      hotelId: row.hotel_id,
      hotelName: row.hotel_name,
      stars: row.stars,
      distanceKm: row.km,
      pricePerNight: Number(row.price),
      total,
      difference: Math.max(0, total - paid),
    });
    if (out.length >= 8) break;
  }
  return out;
}

/** UC-12 step 2: rooms for the same dates that are comparable or better and free right now. */
export async function findAlternatives(incidentId: string) {
  return withTransaction(async (client) => {
    const facts = await lockIncident(client, incidentId);
    if (!facts) throw new GuaranteeError("incident_not_found", 404);
    return candidatesFor(client as PoolClient, facts);
  });
}

/** The property's double-booking count goes up and decides who pays (UC-12 step 5). */
async function verifyDoubleBooking(client: Tx, facts: RoomItemFacts) {
  const counted = await client.query<{ double_booking_count: number }>(
    "update hotels set double_booking_count = double_booking_count + 1 where id = $1 returning double_booking_count",
    [facts.hotel_id],
  );
  const occurrence = counted.rows[0].double_booking_count;
  const bearer = doubleBookingBearer(occurrence);
  // The property is told: a warning the first time, a charge from the second.
  await notifyHost(client, facts.hotel_id, facts.booking_id, occurrence === 1 ? "double_booking_warning" : "double_booking_charge", {
    incidentId: facts.incident_id, occurrence,
  });
  return { occurrence, bearer };
}

type Verified = { occurrence: number; bearer: "FUND" | "PROPERTY" };

function verifiedFrom(facts: RoomItemFacts): Verified | null {
  const occurrence = Number(facts.details.occurrence);
  return Number.isInteger(occurrence) && occurrence > 0 ? { occurrence, bearer: doubleBookingBearer(occurrence) } : null;
}

/** UC-12 steps 2 and 3: the admin offers one of the alternatives to the guest. */
export async function offerReplacement(input: { incidentId: string; adminId: string; roomTypeId: string }) {
  return withTransaction(async (client) => {
    const facts = await lockIncident(client, input.incidentId);
    if (!facts) throw new GuaranteeError("incident_not_found", 404);
    if (facts.status !== "OPEN" && facts.status !== "VERIFIED") throw new GuaranteeError("incident_not_open", 409, { status: facts.status });
    if (facts.item_status !== "CONFIRMED") throw new GuaranteeError("item_not_active", 409);

    await lockRoomTypes(client as PoolClient, null, [facts.room_type_id, input.roomTypeId]);
    const options = await candidatesFor(client as PoolClient, facts, input.roomTypeId);
    const chosen = options[0];
    if (!chosen) throw new GuaranteeError("replacement_unavailable", 409);

    const verified = verifiedFrom(facts) ?? (await verifyDoubleBooking(client, facts));
    await client.query(
      `update incidents
       set status = 'VERIFIED', offered_room_type_id = $2, cost_bearer = $3,
           details = details || $4::jsonb
       where id = $1`,
      [facts.incident_id, chosen.roomTypeId, verified.bearer, JSON.stringify({ occurrence: verified.occurrence, offered: chosen })],
    );
    await notifyGuest(client, facts.booking_id, "room_replacement_offer", {
      incidentId: facts.incident_id, roomName: chosen.roomName, hotelName: chosen.hotelName,
    });
    await logEvent(client, facts.booking_id, "room_offered", input.adminId, { incidentId: facts.incident_id, roomTypeId: chosen.roomTypeId });
    await audit(client, input.adminId, "room_replacement_offered", facts.incident_id, { roomTypeId: chosen.roomTypeId, occurrence: verified.occurrence });
    return { incidentId: facts.incident_id, offered: chosen, occurrence: verified.occurrence, costBearer: verified.bearer };
  });
}

/** UC-12 2a: no room, or the guest says no. The room is refunded in full with compensation. */
async function refundRoom(client: Tx, facts: RoomItemFacts, verified: Verified, why: string, actorId: string | null, compensationOverride?: number) {
  const refund = facts.line_total + facts.tax_total;
  const compensation = compensationOverride ?? compensationFor(refund);
  if (!Number.isInteger(compensation) || compensation < 0 || compensation > refund) throw new GuaranteeError("invalid_compensation", 400);
  await closeItem(client, facts.booking_id, facts.item_id, { status: "CANCELLED", refund });
  const refundIds = await recordIncidentMoney(client, {
    incidentId: facts.incident_id, bookingId: facts.booking_id, refund, compensation,
    reason: "Phòng bị đặt trùng tại chỗ nghỉ",
  });
  await client.query(
    `update incidents
     set status = 'RESOLVED', resolution = 'refund_with_compensation', cost_bearer = $2, cost_amount = $3,
         penalty = $4, refund_amount = $5, compensation = $6, resolved_at = now(),
         details = details || $7::jsonb
     where id = $1`,
    [facts.incident_id, verified.bearer, compensation, verified.bearer === "PROPERTY" ? compensation : 0, refund, compensation,
      JSON.stringify({ occurrence: verified.occurrence, why })],
  );
  await notifyGuest(client, facts.booking_id, "incident_resolved", {
    incidentId: facts.incident_id, type: "DOUBLE_BOOKED", outcome: "refund_with_compensation", refund, compensation,
  });
  await logEvent(client, facts.booking_id, "incident_resolved", actorId, { incidentId: facts.incident_id, outcome: "refund_with_compensation", refund, compensation, why });
  return { outcome: "refund_with_compensation" as const, refund, compensation, refundIds, costBearer: verified.bearer, occurrence: verified.occurrence };
}

/** The admin finds nothing suitable: the guest is refunded in full with compensation. */
export async function refundNoRoom(input: { incidentId: string; adminId: string; compensation?: number }) {
  return withTransaction(async (client) => {
    const facts = await lockIncident(client, input.incidentId);
    if (!facts) throw new GuaranteeError("incident_not_found", 404);
    if (facts.status !== "OPEN" && facts.status !== "VERIFIED") throw new GuaranteeError("incident_not_open", 409, { status: facts.status });
    if (facts.item_status !== "CONFIRMED") throw new GuaranteeError("item_not_active", 409);
    const verified = verifiedFrom(facts) ?? (await verifyDoubleBooking(client, facts));
    const result = await refundRoom(client, facts, verified, "no_room_found", input.adminId, input.compensation);
    await audit(client, input.adminId, "double_booking_refunded", facts.incident_id, { refund: result.refund, compensation: result.compensation });
    return result;
  });
}

/** UC-12 steps 3 and 4: the guest accepts the new room, or declines it. */
export async function answerOffer(input: { incidentId: string; customerId: string; accept: boolean }) {
  const store = holds();
  const holdKey = `move:${input.incidentId}`;
  let held = false;
  try {
    const result = await withTransaction(async (client) => {
      const facts = await lockIncident(client, input.incidentId);
      if (!facts || facts.booking_user_id !== input.customerId) throw new GuaranteeError("incident_not_found", 404);
      if (facts.status !== "VERIFIED" || !facts.offered_room_type_id) throw new GuaranteeError("no_offer", 409, { status: facts.status });
      const verified = verifiedFrom(facts);
      if (!verified) throw new GuaranteeError("no_offer", 409);

      if (!input.accept) return refundRoom(client, facts, verified, "declined", input.customerId);

      const rooms = await lockRoomTypes(client as PoolClient, null, [facts.room_type_id, facts.offered_room_type_id]);
      const target = rooms.find((room) => room.id === facts.offered_room_type_id);
      const targetHotel = await client.query<{ hotel_id: string }>("select hotel_id from room_types where id = $1", [facts.offered_room_type_id]);
      if (!target || !targetHotel.rows[0]) return refundRoom(client, facts, verified, "offer_gone", input.customerId);

      // The new room is held for the whole stay before the booking is moved (UC-12 step 4).
      const capacities = await roomCapacities(client as PoolClient, [target.id], facts.check_in, facts.check_out);
      const hold = await guardHoldStore(() =>
        store.holdAll({
          bookingId: holdKey,
          lines: [{
            holdId: randomUUID(), roomTypeId: target.id, quantity: facts.quantity,
            checkIn: facts.check_in, checkOut: facts.check_out, capacity: capacities.get(target.id) ?? {},
          }],
          ttlSeconds: 60,
        }),
      );
      if (!hold.ok) return refundRoom(client, facts, verified, "offer_gone", input.customerId);
      held = true;

      const nights = nightsOf(facts.check_in, facts.check_out).length;
      const base = Number(target.price) * nights * facts.quantity;
      const newTotal = base + Math.round(base * Number(target.tax_rate));
      const difference = Math.max(0, newTotal - (facts.line_total + facts.tax_total));

      // The guest keeps the price already paid; the old item is MOVED, a new one carries the stay.
      await client.query("update booking_items set status = 'MOVED' where id = $1", [facts.item_id]);
      await client.query(
        `insert into booking_items
          (booking_id, item_type, room_type_id, check_in, check_out, quantity, passengers,
           unit_price, line_total, tax_total, refundable, status)
         values ($1, 'ROOM', $2, $3, $4, $5, $6, $7, $8, $9, $10, 'CONFIRMED')`,
        [facts.booking_id, target.id, facts.check_in, facts.check_out, facts.quantity, facts.passengers,
          facts.unit_price, facts.line_total, facts.tax_total, facts.refundable],
      );
      if (targetHotel.rows[0].hotel_id !== facts.hotel_id) {
        await client.query("update bookings set hotel_id = $2 where id = $1", [facts.booking_id, targetHotel.rows[0].hotel_id]);
      }
      await client.query(
        `update incidents
         set status = 'RESOLVED', resolution = 'moved', cost_amount = $2, penalty = $3, resolved_at = now(),
             details = details || $4::jsonb
         where id = $1`,
        [facts.incident_id, difference, verified.bearer === "PROPERTY" ? difference : 0,
          JSON.stringify({ movedToRoomTypeId: target.id, movedToHotelId: targetHotel.rows[0].hotel_id })],
      );
      await notifyGuest(client, facts.booking_id, "room_moved", { incidentId: facts.incident_id, roomName: target.name });
      await logEvent(client, facts.booking_id, "room_moved", input.customerId, { incidentId: facts.incident_id, roomTypeId: target.id, difference });
      await settleBookingStatus(client, facts.booking_id);
      return { outcome: "moved" as const, refund: 0, compensation: 0, refundIds: [] as string[], costBearer: verified.bearer, occurrence: verified.occurrence, difference };
    });
    return result;
  } finally {
    if (held) await store.release(holdKey).catch(() => undefined);
  }
}

/** UC-12 1a: the property says the room is fine, so the report is closed without any change. */
export async function rejectDoubleBooking(input: { incidentId: string; adminId: string; reason: string }) {
  const reason = input.reason.trim();
  if (!reason) throw new GuaranteeError("reason_required", 400);
  return withTransaction(async (client) => {
    const facts = await lockIncident(client, input.incidentId);
    if (!facts) throw new GuaranteeError("incident_not_found", 404);
    if (facts.status !== "OPEN") throw new GuaranteeError("incident_not_open", 409, { status: facts.status });
    await client.query(
      "update incidents set status = 'CLOSED', resolution = $2, closed_at = now() where id = $1",
      [facts.incident_id, `Không xác nhận được: ${reason}`],
    );
    await notifyGuest(client, facts.booking_id, "incident_closed", { incidentId: facts.incident_id, reason });
    await logEvent(client, facts.booking_id, "incident_closed", input.adminId, { incidentId: facts.incident_id, reason });
    await audit(client, input.adminId, "incident_rejected", facts.incident_id, { reason });
    return { outcome: "closed_without_refund" as const };
  });
}
