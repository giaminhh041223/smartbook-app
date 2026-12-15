// The guarantee policy of report section 2.2.4 as plain functions. The thresholds the
// report names are used as written; the ones it leaves open (penalty and compensation
// amounts) are initial assumptions kept here so they can be agreed with partners later.
import { TransportError } from "../transport";

export class GuaranteeError extends TransportError {}

export const INCIDENT_SLA_HOURS = 24;
/** A car is late after this many minutes (UC-09 4.2). */
export const LATE_THRESHOLD_MINUTES = 15;
export const LATE_REFUND_RATE = 0.5;
/** Free waiting time before a guest counts as absent (UC-09 4.4). */
export const FREE_WAIT_MINUTES = 15;
export const FREE_WAIT_AIRPORT_MINUTES = 60;
/** Replacement taxi after a driver no-show, at most this much (UC-09 4.3). */
export const TAXI_REIMBURSEMENT_CAP = 500_000;
/** A partner with this many confirmed violations is referred for contract action (UC-11 1b). */
export const PARTNER_VIOLATION_LIMIT = 3;
/** Assumption: the contractual penalty is a share of the ride price. */
export const PARTNER_PENALTY_RATE = 0.2;
/** Assumption: compensation on top of a full refund is a share of the amount refunded. */
export const COMPENSATION_RATE = 0.1;
/** A replacement room or a waitlist offer is kept for the guest this long. */
export const OFFER_HOLD_SECONDS = 30 * 60;

export type TransportType = "CAR_UNAVAILABLE" | "LATE_PICKUP" | "DRIVER_NO_SHOW" | "GUEST_NO_SHOW";

export const TRANSPORT_TYPES: TransportType[] = ["CAR_UNAVAILABLE", "LATE_PICKUP", "DRIVER_NO_SHOW", "GUEST_NO_SHOW"];

/** The time the car is expected: the flight landing for airport pickups, else the pickup. */
export function expectedAt(trip: { pickupTime: Date; landingTime: Date | null }) {
  return (trip.landingTime ?? trip.pickupTime).getTime();
}

/** Minutes the car arrived after it was expected; null until the driver reports arrival. */
export function minutesLate(trip: { pickupTime: Date; landingTime: Date | null; arrivedAt: Date | null }) {
  if (!trip.arrivedAt) return null;
  return Math.round((trip.arrivedAt.getTime() - expectedAt(trip)) / 60_000);
}

/** When the free waiting time ends: 15 minutes after pickup, 60 after landing at an airport. */
export function freeWaitEndsAt(trip: { pickupTime: Date; landingTime: Date | null }) {
  return trip.landingTime
    ? trip.landingTime.getTime() + FREE_WAIT_AIRPORT_MINUTES * 60_000
    : trip.pickupTime.getTime() + FREE_WAIT_MINUTES * 60_000;
}

export function partnerPenalty(type: TransportType, ridePrice: number) {
  return type === "GUEST_NO_SHOW" ? 0 : Math.round(ridePrice * PARTNER_PENALTY_RATE);
}

export function compensationFor(amount: number) {
  return Math.round(amount * COMPENSATION_RATE);
}

/** Who bears the cost of a double-booked room: the fund the first time, the property after. */
export function doubleBookingBearer(occurrence: number) {
  return occurrence <= 1 ? ("FUND" as const) : ("PROPERTY" as const);
}
