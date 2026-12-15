import {
  type HoldRecord,
  type HoldRequest,
  type HoldResult,
  type HoldState,
  type HoldStore,
  heldKey,
  nightsOf,
} from "./types";

type Entry = HoldRecord;

/**
 * In-process store with the same rules as the Redis one. Used by tests and by local
 * development when REDIS_URL is not set. It is never used in production.
 */
export function createMemoryHoldStore(now: () => number = Date.now): HoldStore {
  const holds = new Map<string, Entry>();
  const byBooking = new Map<string, Set<string>>();

  function live() {
    const t = now();
    for (const [id, hold] of holds) {
      if (hold.expiresAt.getTime() <= t) {
        holds.delete(id);
        byBooking.get(hold.bookingId)?.delete(id);
      }
    }
    return holds;
  }

  function held(roomTypeId: string, date: string) {
    let total = 0;
    for (const hold of live().values()) {
      if (hold.roomTypeId === roomTypeId && hold.checkIn <= date && hold.checkOut > date) {
        total += hold.quantity;
      }
    }
    return total;
  }

  return {
    async holdAll(request: HoldRequest): Promise<HoldResult> {
      live();
      const need = new Map<string, number>();
      for (const line of request.lines) {
        for (const date of nightsOf(line.checkIn, line.checkOut)) {
          const key = heldKey(line.roomTypeId, date);
          const wanted = (need.get(key) ?? 0) + line.quantity;
          need.set(key, wanted);
          const free = (line.capacity[date] ?? 0) - held(line.roomTypeId, date);
          if (wanted > free) {
            return {
              ok: false,
              roomTypeId: line.roomTypeId,
              date,
              availableRooms: Math.max(0, free),
            };
          }
        }
      }
      const expiresAt = new Date(now() + request.ttlSeconds * 1000);
      const ids = byBooking.get(request.bookingId) ?? new Set<string>();
      for (const line of request.lines) {
        holds.set(line.holdId, {
          holdId: line.holdId,
          bookingId: request.bookingId,
          roomTypeId: line.roomTypeId,
          quantity: line.quantity,
          checkIn: line.checkIn,
          checkOut: line.checkOut,
          expiresAt,
          paymentSessionOpen: false,
          status: "ACTIVE",
        });
        ids.add(line.holdId);
      }
      byBooking.set(request.bookingId, ids);
      return { ok: true, expiresAt };
    },

    async checkActive(bookingId: string): Promise<HoldState> {
      live();
      const ids = [...(byBooking.get(bookingId) ?? [])].filter((id) => holds.has(id));
      if (!ids.length) return { active: false, expiresAt: null, paymentOpen: false, holdIds: [] };
      const entries = ids.map((id) => holds.get(id)!);
      return {
        active: true,
        expiresAt: new Date(Math.min(...entries.map((entry) => entry.expiresAt.getTime()))),
        paymentOpen: entries.some((entry) => entry.paymentSessionOpen),
        holdIds: ids,
      };
    },

    async extendTo(bookingId: string, expiresAt: Date) {
      live();
      const wanted = byBooking.get(bookingId);
      const ids = [...(wanted ?? [])];
      if (!ids.length || ids.some((id) => !holds.has(id))) return false;
      for (const id of ids) {
        const hold = holds.get(id)!;
        hold.expiresAt = expiresAt;
        hold.paymentSessionOpen = true;
        hold.status = "PAYMENT_OPEN";
      }
      return true;
    },

    async release(bookingId: string) {
      for (const id of byBooking.get(bookingId) ?? []) holds.delete(id);
      byBooking.delete(bookingId);
    },

    async heldCounts(from: string, to: string) {
      const counts = new Map<string, number>();
      for (const hold of live().values()) {
        for (const date of nightsOf(hold.checkIn, hold.checkOut)) {
          if (date >= from && date < to) {
            const key = heldKey(hold.roomTypeId, date);
            counts.set(key, (counts.get(key) ?? 0) + hold.quantity);
          }
        }
      }
      return counts;
    },

    async activeHolds(from: string, to: string) {
      return [...live().values()].filter((hold) => hold.checkIn < to && hold.checkOut > from);
    },
  };
}
