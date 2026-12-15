// Room holds (report section 4.2.1.5, M_Hold). A hold protects room-nights while a
// guest pays. Holds are short-lived and live in Redis; PostgreSQL keeps the booking.

export type HoldStatus = "ACTIVE" | "PAYMENT_OPEN" | "CONVERTED" | "RELEASED" | "EXPIRED";

/** One room type and quantity, with the stock left on each night before holds. */
export type HoldLine = {
  holdId: string;
  roomTypeId: string;
  quantity: number;
  checkIn: string;
  checkOut: string;
  /** Rooms still free on each night of the stay once paid bookings are counted. */
  capacity: Record<string, number>;
};

export type HoldRequest = {
  bookingId: string;
  lines: HoldLine[];
  ttlSeconds: number;
};

export type HoldResult =
  | { ok: true; expiresAt: Date }
  | { ok: false; roomTypeId: string; date: string; availableRooms: number };

export type HoldState = {
  active: boolean;
  expiresAt: Date | null;
  paymentOpen: boolean;
  holdIds: string[];
};

export type HoldRecord = {
  holdId: string;
  bookingId: string;
  roomTypeId: string;
  quantity: number;
  checkIn: string;
  checkOut: string;
  expiresAt: Date;
  paymentSessionOpen: boolean;
  status: HoldStatus;
};

export interface HoldStore {
  /** Holds every room-night of the request, or none of them. */
  holdAll(request: HoldRequest): Promise<HoldResult>;
  /** Whether the booking still has a valid hold. */
  checkActive(bookingId: string): Promise<HoldState>;
  /** Extends a live hold and marks its payment session open. False if any hold is gone. */
  extendTo(bookingId: string, expiresAt: Date): Promise<boolean>;
  /** Removes every hold of the booking. Safe to repeat. */
  release(bookingId: string): Promise<void>;
  /** Rooms held per `${roomTypeId}|${date}` for nights in [from, to). */
  heldCounts(from: string, to: string): Promise<Map<string, number>>;
  /** Live holds that cover any night in [from, to). */
  activeHolds(from: string, to: string): Promise<HoldRecord[]>;
}

export class HoldStoreUnavailableError extends Error {
  constructor(message = "hold_store_unavailable") {
    super(message);
  }
}

export function heldKey(roomTypeId: string, date: string) {
  return `${roomTypeId}|${date}`;
}

export function nightsOf(checkIn: string, checkOut: string) {
  const dates: string[] = [];
  const end = Date.parse(`${checkOut}T00:00:00Z`);
  for (let t = Date.parse(`${checkIn}T00:00:00Z`); t < end && dates.length < 366; t += 86_400_000) {
    dates.push(new Date(t).toISOString().slice(0, 10));
  }
  return dates;
}
