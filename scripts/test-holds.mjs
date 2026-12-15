// Contract test for the hold store (report section 4.2.1.5). The same assertions run
// against the in-process store and, when REDIS_URL is set, against real Redis.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createLoader } from "./lib/load-ts.mjs";

const { load } = createLoader();
const { createMemoryHoldStore } = load("src/lib/holds/memory.ts");
const { createRedisHoldStore } = load("src/lib/holds/redis.ts");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ROOM_A = randomUUID();
const ROOM_B = randomUUID();

function line(roomTypeId, quantity, checkIn, checkOut, free) {
  const capacity = {};
  for (let t = Date.parse(checkIn); t < Date.parse(checkOut); t += 86_400_000) {
    capacity[new Date(t).toISOString().slice(0, 10)] = free;
  }
  return { holdId: randomUUID(), roomTypeId, quantity, checkIn, checkOut, capacity };
}

async function contract(name, store) {
  const bookingOne = randomUUID();
  const bookingTwo = randomUUID();

  // All-or-nothing: the second line cannot fit, so the first must not be held either.
  const refused = await store.holdAll({
    bookingId: bookingOne,
    ttlSeconds: 60,
    lines: [line(ROOM_A, 1, "2030-05-01", "2030-05-03", 2), line(ROOM_B, 3, "2030-05-01", "2030-05-03", 2)],
  });
  assert.equal(refused.ok, false, `${name}: second line is too large`);
  assert.equal(refused.roomTypeId, ROOM_B);
  assert.equal(refused.availableRooms, 2);
  assert.equal((await store.checkActive(bookingOne)).active, false, `${name}: nothing was held`);
  assert.equal((await store.heldCounts("2030-05-01", "2030-05-03")).size, 0, `${name}: no stray counters`);

  // Two room types in one hold.
  const first = await store.holdAll({
    bookingId: bookingOne,
    ttlSeconds: 60,
    lines: [line(ROOM_A, 2, "2030-05-01", "2030-05-03", 2), line(ROOM_B, 1, "2030-05-02", "2030-05-03", 2)],
  });
  assert.equal(first.ok, true, `${name}: hold accepted`);
  assert.ok(first.expiresAt.getTime() > Date.now() + 50_000, `${name}: ttl about 60 s`);
  const state = await store.checkActive(bookingOne);
  assert.equal(state.active, true);
  assert.equal(state.holdIds.length, 2);
  assert.equal(state.paymentOpen, false);

  // Held rooms reduce what the next guest can hold.
  const counts = await store.heldCounts("2030-05-01", "2030-05-04");
  assert.equal(counts.get(`${ROOM_A}|2030-05-01`), 2);
  assert.equal(counts.get(`${ROOM_A}|2030-05-02`), 2);
  assert.equal(counts.get(`${ROOM_B}|2030-05-02`), 1);
  assert.equal(counts.get(`${ROOM_A}|2030-05-03`), undefined, "check-out night is not held");
  const blocked = await store.holdAll({
    bookingId: bookingTwo,
    ttlSeconds: 60,
    lines: [line(ROOM_A, 1, "2030-05-02", "2030-05-04", 2)],
  });
  assert.equal(blocked.ok, false, `${name}: second guest blocked`);
  assert.equal(blocked.date, "2030-05-02");
  assert.equal(blocked.availableRooms, 0);
  assert.equal((await store.activeHolds("2030-05-01", "2030-05-02")).length, 1);

  // A payment session extends the hold and marks it open.
  assert.equal(await store.extendTo(bookingOne, new Date(Date.now() + 120_000)), true);
  const extended = await store.checkActive(bookingOne);
  assert.equal(extended.paymentOpen, true);
  assert.ok(extended.expiresAt.getTime() > Date.now() + 100_000, `${name}: hold extended`);

  // Release is idempotent and frees the rooms.
  await store.release(bookingOne);
  await store.release(bookingOne);
  assert.equal((await store.checkActive(bookingOne)).active, false);
  assert.equal((await store.heldCounts("2030-05-01", "2030-05-04")).size, 0);
  const afterRelease = await store.holdAll({
    bookingId: bookingTwo,
    ttlSeconds: 60,
    lines: [line(ROOM_A, 2, "2030-05-02", "2030-05-04", 2)],
  });
  assert.equal(afterRelease.ok, true, `${name}: rooms free again`);
  await store.release(bookingTwo);

  // The same room type listed twice in one request cannot exceed capacity together.
  const doubled = await store.holdAll({
    bookingId: bookingOne,
    ttlSeconds: 60,
    lines: [line(ROOM_A, 2, "2030-05-10", "2030-05-11", 3), line(ROOM_A, 2, "2030-05-10", "2030-05-11", 3)],
  });
  assert.equal(doubled.ok, false, `${name}: repeated lines are summed`);

  // Expiry frees rooms without any cleanup, and extending a dead hold fails.
  const short = await store.holdAll({
    bookingId: bookingTwo,
    ttlSeconds: 1,
    lines: [line(ROOM_B, 2, "2030-06-01", "2030-06-02", 2)],
  });
  assert.equal(short.ok, true);
  assert.equal((await store.holdAll({
    bookingId: bookingOne, ttlSeconds: 60, lines: [line(ROOM_B, 1, "2030-06-01", "2030-06-02", 2)],
  })).ok, false);
  await sleep(1300);
  assert.equal((await store.checkActive(bookingTwo)).active, false, `${name}: hold expired`);
  assert.equal(await store.extendTo(bookingTwo, new Date(Date.now() + 60_000)), false);
  assert.equal((await store.heldCounts("2030-06-01", "2030-06-02")).size, 0);
  const afterExpiry = await store.holdAll({
    bookingId: bookingOne, ttlSeconds: 60, lines: [line(ROOM_B, 2, "2030-06-01", "2030-06-02", 2)],
  });
  assert.equal(afterExpiry.ok, true, `${name}: expired hold no longer blocks`);
  await store.release(bookingOne);

  // Racing guests: five at once for two rooms, exactly two succeed.
  const racers = Array.from({ length: 5 }, () => randomUUID());
  const results = await Promise.all(racers.map((bookingId) => store.holdAll({
    bookingId, ttlSeconds: 60, lines: [line(ROOM_A, 1, "2030-07-01", "2030-07-03", 2)],
  })));
  assert.equal(results.filter((result) => result.ok).length, 2, `${name}: exactly two racers win`);
  for (const id of racers) await store.release(id);
  console.log(`PASS  hold store contract (${name})`);
}

await contract("memory", createMemoryHoldStore());

if (process.env.REDIS_URL) {
  const store = createRedisHoldStore(process.env.REDIS_URL);
  try {
    await contract("redis", store);
  } finally {
    await store.close();
  }
} else {
  console.log("SKIP  hold store contract (redis): REDIS_URL is not set");
}
