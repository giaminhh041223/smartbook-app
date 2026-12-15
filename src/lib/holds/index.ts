import "server-only";
import { createMemoryHoldStore } from "./memory";
import { createRedisHoldStore } from "./redis";
import { type HoldStore, HoldStoreUnavailableError } from "./types";

export * from "./types";

const globalStore = globalThis as typeof globalThis & { __smartbookHolds?: HoldStore };

/**
 * Redis in production. Without REDIS_URL, development and tests use an in-process
 * store; production refuses to take bookings instead of holding rooms in one process.
 */
export function getHoldStore(): HoldStore {
  if (globalStore.__smartbookHolds) return globalStore.__smartbookHolds;
  const url = process.env.REDIS_URL;
  if (url) {
    globalStore.__smartbookHolds = createRedisHoldStore(url);
  } else if (process.env.NODE_ENV !== "production") {
    globalStore.__smartbookHolds = createMemoryHoldStore();
  } else {
    throw new HoldStoreUnavailableError("redis_not_configured");
  }
  return globalStore.__smartbookHolds;
}
