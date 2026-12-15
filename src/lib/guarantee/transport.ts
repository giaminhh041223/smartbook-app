import "server-only";
import { withTransaction } from "../db";
import {
  FREE_WAIT_MINUTES,
  GuaranteeError,
  LATE_REFUND_RATE,
  LATE_THRESHOLD_MINUTES,
  PARTNER_VIOLATION_LIMIT,
  TAXI_REIMBURSEMENT_CAP,
  type TransportType,
  compensationFor,
  freeWaitEndsAt,
  minutesLate,
  partnerPenalty,
} from "./policy";
import { type Tx, audit, closeItem, logEvent, notifyGuest, notifyPartner, recordIncidentMoney, settleBookingStatus } from "./common";

// UC-09: transport incidents. A ride that goes wrong is reported (by the guest, by the partner,
// or by the system when a partner does not answer), the admin confirms the type, and the
// guarantee policy decides the replacement, the refund and the partner's penalty.

type TripFacts = {
  trip_id: string;
  trip_status: string;
  partner_id: string;
  pickup_time: Date;
  landing_time: Date | null;
  arrived_at: Date | null;
  item_id: string;
  booking_id: string;
  line_total: number;
  tax_total: number;
  item_status: string;
  user_id: string | null;
  hotel_id: string;
};

async function lockTripFacts(client: Tx, tripId: string) {
  const found = await client.query<TripFacts>(
    `select t.id as trip_id, t.status as trip_status, t.partner_id, t.pickup_time, t.landing_time, t.arrived_at,
            i.id as item_id, i.booking_id, i.line_total, i.tax_total, i.status as item_status,
            b.user_id, b.hotel_id
     from trips t
     join booking_items i on i.id = t.item_id
     join bookings b on b.id = i.booking_id
     where t.id = $1
     for update of t`,
    [tripId],
  );
  return found.rows[0] ?? null;
}

/** An incident the same ride already has open is returned instead of a second one. */
export async function raiseTransportIncident(
  client: Tx,
  input: { tripId: string; type: TransportType; reportedBy: string | null; note?: string | null },
) {
  const facts = await lockTripFacts(client, input.tripId);
  if (!facts) throw new GuaranteeError("trip_not_found", 404);
  const open = await client.query<{ id: string }>(
    "select id from incidents where trip_id = $1 and status in ('OPEN', 'VERIFIED')",
    [input.tripId],
  );
  if (open.rows[0]) return { id: open.rows[0].id, created: false };

  const created = await client.query<{ id: string }>(
    `insert into incidents (kind, type, booking_id, item_id, trip_id, hotel_id, reported_by, details)
     values ('TRANSPORT', $1, $2, $3, $4, $5, $6, $7::jsonb) returning id`,
    [
      input.type,
      facts.booking_id,
      facts.item_id,
      input.tripId,
      facts.hotel_id,
      input.reportedBy,
      JSON.stringify({ note: input.note ?? null, tripStatus: facts.trip_status }),
    ],
  );
  await logEvent(client, facts.booking_id, "incident_opened", input.reportedBy, { incidentId: created.rows[0].id, type: input.type });
  return { id: created.rows[0].id, created: true };
}

/**
 * UC-09 steps 1 and 2 for a guest or a partner. A guest can report a missing car, a late car or
 * a driver who did not come once the time has come; a partner reports an absent guest after the
 * free waiting time.
 */
export async function reportTransportIncident(input: {
  tripId: string;
  type: TransportType;
  actor: { id: string; role: string; partnerId?: string | null };
  note?: string | null;
  /** When given, the ride must belong to this booking. */
  bookingId?: string;
  now?: number;
}) {
  const now = input.now ?? Date.now();
  return withTransaction(async (client) => {
    const facts = await lockTripFacts(client, input.tripId);
    if (!facts || (input.bookingId && facts.booking_id !== input.bookingId)) throw new GuaranteeError("trip_not_found", 404);
    const pickup = new Date(facts.pickup_time).getTime();

    if (input.actor.role === "partner") {
      if (!input.actor.partnerId || input.actor.partnerId !== facts.partner_id) throw new GuaranteeError("trip_not_found", 404);
      if (input.type !== "GUEST_NO_SHOW") throw new GuaranteeError("type_not_allowed", 403);
      if (facts.trip_status !== "ASSIGNED") throw new GuaranteeError("trip_not_assigned", 409, { status: facts.trip_status });
    } else {
      if (facts.user_id !== input.actor.id) throw new GuaranteeError("trip_not_found", 404);
      if (input.type === "GUEST_NO_SHOW") throw new GuaranteeError("type_not_allowed", 403);
      if (facts.trip_status === "CANCELLED") throw new GuaranteeError("trip_cancelled", 409);
      if (facts.trip_status === "COMPLETED" && now - pickup > 48 * 3_600_000) throw new GuaranteeError("report_window_closed", 409);
      // A late or missing driver can only be reported once the pickup time has come.
      if (input.type !== "CAR_UNAVAILABLE" && now < pickup) throw new GuaranteeError("too_early", 409, { pickupTime: new Date(pickup).toISOString() });
    }
    return raiseTransportIncident(client, { tripId: input.tripId, type: input.type, reportedBy: input.actor.id, note: input.note });
  });
}

export type ResolveInput = {
  incidentId: string;
  adminId: string;
  action: "confirm" | "reject";
  reason?: string | null;
  /** Replacement taxi paid by the guest after a driver no-show, up to the cap. */
  taxiReimbursement?: number;
  /** Overrides the default compensation or the partner penalty. */
  compensation?: number;
  penalty?: number;
  now?: number;
};

type IncidentRow = {
  id: string;
  kind: string;
  type: string;
  status: string;
  booking_id: string;
  item_id: string;
  trip_id: string;
  details: Record<string, unknown>;
};

/** UC-09 steps 3 to 5: the admin confirms (or rejects) the report and the policy is applied. */
export async function resolveTransportIncident(input: ResolveInput) {
  const now = input.now ?? Date.now();
  return withTransaction(async (client) => {
    const found = await client.query<IncidentRow>(
      `select id, kind, type, status, booking_id, item_id, trip_id, details
       from incidents where id = $1 for update`,
      [input.incidentId],
    );
    const incident = found.rows[0];
    if (!incident || incident.kind !== "TRANSPORT") throw new GuaranteeError("incident_not_found", 404);
    if (incident.status !== "OPEN") throw new GuaranteeError("incident_not_open", 409, { status: incident.status });

    // 3a: a report that cannot be confirmed is closed without a refund, and the guest is told why.
    if (input.action === "reject") {
      const reason = (input.reason ?? "").trim();
      if (!reason) throw new GuaranteeError("reason_required", 400);
      await client.query(
        `update incidents set status = 'CLOSED', resolution = $2, closed_at = now() where id = $1`,
        [incident.id, `Không xác nhận được: ${reason}`],
      );
      await notifyGuest(client, incident.booking_id, "incident_closed", { incidentId: incident.id, reason });
      await logEvent(client, incident.booking_id, "incident_closed", input.adminId, { incidentId: incident.id, reason });
      await audit(client, input.adminId, "incident_rejected", incident.id, { reason });
      return { outcome: "closed_without_refund" as const, refundIds: [] as string[], partnerAtLimit: false };
    }

    const facts = await lockTripFacts(client, incident.trip_id);
    if (!facts) throw new GuaranteeError("trip_not_found", 404);
    const price = facts.line_total + facts.tax_total;
    const type = incident.type as TransportType;
    const times = {
      pickupTime: new Date(facts.pickup_time),
      landingTime: facts.landing_time ? new Date(facts.landing_time) : null,
      arrivedAt: facts.arrived_at ? new Date(facts.arrived_at) : null,
    };
    const late = minutesLate(times);
    const penalty = input.penalty ?? partnerPenalty(type, price);
    if (!Number.isInteger(penalty) || penalty < 0 || penalty > price) throw new GuaranteeError("invalid_penalty", 400);

    let outcome: string;
    let refund = 0;
    let compensation = 0;
    let costBearer: "FUND" | "PARTNER" | null = null;
    let costAmount = 0;
    let violation = type !== "GUEST_NO_SHOW";
    const detail: Record<string, unknown> = { lateMinutes: late };

    if (type === "CAR_UNAVAILABLE") {
      const original = await client.query<{
        route_fare_id: string; destination_id: string | null; direction: string; origin: string;
        destination: string; capacity: number; passengers: number | null; luggage: number | null; line_total: number;
      }>(
        `select i.route_fare_id, rf.destination_id, rf.direction, rf.origin, rf.destination, rf.capacity,
                i.passengers, i.luggage, i.line_total
         from booking_items i join route_fares rf on rf.id = i.route_fare_id where i.id = $1`,
        [facts.item_id],
      );
      const base = original.rows[0];
      // The same route from another active partner, in the same or a bigger class.
      const candidate = await client.query<{ id: string; partner_id: string; fixed_price: number; sla: number; vehicle_type: string }>(
        `select rf.id, rf.partner_id, rf.fixed_price, p.sla_response_minutes as sla, rf.vehicle_type
         from route_fares rf join partners p on p.id = rf.partner_id
         where rf.active and p.status = 'ACTIVE' and rf.partner_id <> $1
           and rf.destination_id is not distinct from $2::uuid and rf.direction = $3
           and rf.origin = $4 and rf.destination = $5
           and rf.capacity >= greatest($6::int, $7::int) and rf.luggage_limit >= $8::int
         order by rf.fixed_price, rf.capacity, rf.id limit 1`,
        [facts.partner_id, base.destination_id, base.direction, base.origin, base.destination,
          base.capacity, base.passengers ?? 1, base.luggage ?? 0],
      );
      const replacement = candidate.rows[0];
      if (replacement) {
        // The guest pays nothing more; the guarantee fund covers a dearer fare (UC-09 4.1).
        const difference = Math.max(0, replacement.fixed_price - base.line_total);
        await client.query("update booking_items set route_fare_id = $2 where id = $1", [facts.item_id, replacement.id]);
        await client.query(
          `update trips set partner_id = $2, vehicle_id = null, driver_id = null, status = 'REQUESTED',
                  assigned_at = null, arrived_at = null, response_deadline = now() + make_interval(mins => $3::int),
                  updated_at = now()
           where id = $1`,
          [facts.trip_id, replacement.partner_id, replacement.sla],
        );
        await notifyPartner(client, replacement.partner_id, facts.booking_id, "trip_requested", { tripId: facts.trip_id, replacement: true });
        outcome = "replacement";
        costBearer = "FUND";
        costAmount = difference;
        Object.assign(detail, { replacementPartnerId: replacement.partner_id, replacementFareId: replacement.id, vehicleType: replacement.vehicle_type });
      } else {
        // No replacement: the ride is refunded in full with compensation.
        refund = price;
        compensation = input.compensation ?? compensationFor(price);
        await client.query("update trips set status = 'CANCELLED', updated_at = now() where id = $1", [facts.trip_id]);
        await closeItem(client, facts.booking_id, facts.item_id, { status: "CANCELLED", refund });
        outcome = "refund_with_compensation";
        costBearer = "FUND";
        costAmount = compensation;
      }
    } else if (type === "LATE_PICKUP") {
      if (late !== null && late <= LATE_THRESHOLD_MINUTES) {
        throw new GuaranteeError("not_late_enough", 409, { lateMinutes: late, thresholdMinutes: LATE_THRESHOLD_MINUTES });
      }
      refund = Math.round(price * LATE_REFUND_RATE);
      await client.query("update booking_items set refund_total = refund_total + $2 where id = $1", [facts.item_id, refund]);
      await client.query("update bookings set refund_total = refund_total + $2 where id = $1", [facts.booking_id, refund]);
      outcome = "partial_refund";
      costBearer = "PARTNER";
      costAmount = refund;
    } else if (type === "DRIVER_NO_SHOW") {
      const taxi = input.taxiReimbursement ?? 0;
      if (!Number.isInteger(taxi) || taxi < 0 || taxi > TAXI_REIMBURSEMENT_CAP) {
        throw new GuaranteeError("invalid_taxi_amount", 400, { cap: TAXI_REIMBURSEMENT_CAP });
      }
      refund = price;
      compensation = taxi;
      await client.query("update trips set status = 'CANCELLED', updated_at = now() where id = $1", [facts.trip_id]);
      await closeItem(client, facts.booking_id, facts.item_id, { status: "CANCELLED", refund });
      outcome = "refund_with_taxi";
      costBearer = "FUND";
      costAmount = taxi;
    } else {
      // GUEST_NO_SHOW: the ride counts as done once the free waiting time has passed.
      const endsAt = freeWaitEndsAt(times);
      if (now < endsAt) {
        throw new GuaranteeError("free_wait_not_elapsed", 409, {
          endsAt: new Date(endsAt).toISOString(),
          freeWaitMinutes: times.landingTime ? 60 : FREE_WAIT_MINUTES,
        });
      }
      await client.query("update trips set status = 'COMPLETED', arrived_at = coalesce(arrived_at, now()), updated_at = now() where id = $1", [facts.trip_id]);
      await closeItem(client, facts.booking_id, facts.item_id, { status: "COMPLETED", refund: 0 });
      outcome = "completed_without_refund";
      violation = false;
    }

    // The partner is charged its penalty and counts one more violation (UC-09 step 5).
    let partnerAtLimit = false;
    if (violation) {
      const counted = await client.query<{ violation_count: number }>(
        "update partners set violation_count = violation_count + 1 where id = $1 returning violation_count",
        [facts.partner_id],
      );
      partnerAtLimit = (counted.rows[0]?.violation_count ?? 0) >= PARTNER_VIOLATION_LIMIT;
      detail.violationCount = counted.rows[0]?.violation_count;
    }
    const charged = violation ? penalty : 0;

    const refundIds = await recordIncidentMoney(client, {
      incidentId: incident.id,
      bookingId: facts.booking_id,
      refund,
      compensation,
      reason: `Sự cố xe đưa đón (${type})`,
    });
    await client.query(
      `update incidents
       set status = 'RESOLVED', resolution = $2, penalty = $3, cost_bearer = $4, cost_amount = $5,
           refund_amount = $6, compensation = $7, details = details || $8::jsonb, resolved_at = now()
       where id = $1`,
      [incident.id, outcome, charged, costBearer, costAmount, refund, compensation, JSON.stringify({ ...detail, partnerAtLimit })],
    );
    if (violation) {
      await notifyPartner(client, facts.partner_id, facts.booking_id, "partner_penalty", {
        incidentId: incident.id, type, penalty: charged, partnerAtLimit,
      });
    }
    await notifyGuest(client, facts.booking_id, "incident_resolved", { incidentId: incident.id, type, outcome, refund, compensation });
    await settleBookingStatus(client, facts.booking_id);
    await logEvent(client, facts.booking_id, "incident_resolved", input.adminId, { incidentId: incident.id, type, outcome, refund, compensation, penalty: charged });
    await audit(client, input.adminId, "incident_resolved", incident.id, { type, outcome, refund, compensation, penalty: charged });
    return { outcome, refundIds, partnerAtLimit, refund, compensation, penalty: charged };
  });
}

/** Closes a resolved incident once everything it needed has happened (the 24-hour target of BR-07). */
export async function closeResolvedIncident(incidentId: string, adminId: string) {
  return withTransaction(async (client) => {
    const found = await client.query<{ status: string; booking_id: string | null }>(
      "select status, booking_id from incidents where id = $1 for update",
      [incidentId],
    );
    const row = found.rows[0];
    if (!row) throw new GuaranteeError("incident_not_found", 404);
    if (row.status !== "RESOLVED") throw new GuaranteeError("incident_not_resolved", 409, { status: row.status });
    await client.query("update incidents set status = 'CLOSED', closed_at = now() where id = $1", [incidentId]);
    await logEvent(client, row.booking_id, "incident_closed", adminId, { incidentId });
    await audit(client, adminId, "incident_closed", incidentId, {});
    return { id: incidentId, status: "CLOSED" as const };
  });
}
