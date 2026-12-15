import { createClient } from "redis";
import {
  type HoldRecord,
  type HoldRequest,
  type HoldResult,
  type HoldState,
  type HoldStatus,
  type HoldStore,
  HoldStoreUnavailableError,
  heldKey,
  nightsOf,
} from "./types";

// Key layout follows report Table 4.4:
//   hold:{hold_id}                 hash  one hold, expires with the hold
//   hold:booking:{booking_id}      set   every hold_id of a booking
//   hold:inv:{room_type}:{date}    hash  hold_id -> rooms held that night
// Every script reads the Redis clock, so the app servers do not need synchronised time.

const NOW = `
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local function bump(key, expiry)
  local ttl = redis.call('PTTL', key)
  if ttl < 0 or now + ttl < expiry then redis.call('PEXPIREAT', key, expiry) end
end
`;

// ARGV: ttl_ms, booking_id, line_count, then per line:
//   hold_id, room_type_id, quantity, check_in, check_out, night_count, (date, capacity)*
// Returns {1, expires_at_ms} or {0, room_type_id, date, available}.
const HOLD_ALL = `${NOW}
local expiry = now + tonumber(ARGV[1])
local booking = ARGV[2]
local lineCount = tonumber(ARGV[3])
local at = 4
local lines = {}
local wanted = {}
for i = 1, lineCount do
  local line = {
    id = ARGV[at], rt = ARGV[at + 1], qty = tonumber(ARGV[at + 2]),
    ci = ARGV[at + 3], co = ARGV[at + 4], keys = {}
  }
  local nights = tonumber(ARGV[at + 5])
  at = at + 6
  for n = 1, nights do
    local date = ARGV[at]
    local capacity = tonumber(ARGV[at + 1])
    at = at + 2
    local key = 'hold:inv:' .. line.rt .. ':' .. date
    local held = 0
    local entries = redis.call('HGETALL', key)
    for j = 1, #entries, 2 do
      if redis.call('EXISTS', 'hold:' .. entries[j]) == 1 then
        held = held + tonumber(entries[j + 1])
      else
        redis.call('HDEL', key, entries[j])
      end
    end
    wanted[key] = (wanted[key] or 0) + line.qty
    if held + wanted[key] > capacity then
      local free = capacity - held
      if free < 0 then free = 0 end
      return {0, line.rt, date, free}
    end
    line.keys[#line.keys + 1] = key
  end
  lines[#lines + 1] = line
end
local bookingKey = 'hold:booking:' .. booking
for _, line in ipairs(lines) do
  redis.call('HSET', 'hold:' .. line.id,
    'booking_id', booking, 'room_type_id', line.rt, 'quantity', line.qty,
    'check_in', line.ci, 'check_out', line.co, 'expires_at', expiry,
    'payment_session_open', 'false', 'status', 'ACTIVE',
    'inv_keys', table.concat(line.keys, ','))
  redis.call('PEXPIREAT', 'hold:' .. line.id, expiry)
  redis.call('SADD', bookingKey, line.id)
  for _, key in ipairs(line.keys) do
    redis.call('HSET', key, line.id, line.qty)
    bump(key, expiry)
  end
end
bump(bookingKey, expiry)
return {1, expiry}
`;

// ARGV: ttl_ms, booking_id. Returns the new expiry, or 0 if any hold is already gone.
const EXTEND = `${NOW}
local expiry = now + tonumber(ARGV[1])
local bookingKey = 'hold:booking:' .. ARGV[2]
local ids = redis.call('SMEMBERS', bookingKey)
if #ids == 0 then return 0 end
for _, id in ipairs(ids) do
  if redis.call('EXISTS', 'hold:' .. id) == 0 then return 0 end
end
for _, id in ipairs(ids) do
  local key = 'hold:' .. id
  redis.call('HSET', key, 'expires_at', expiry, 'payment_session_open', 'true', 'status', 'PAYMENT_OPEN')
  redis.call('PEXPIREAT', key, expiry)
  local invKeys = redis.call('HGET', key, 'inv_keys')
  if invKeys then
    for inv in string.gmatch(invKeys, '[^,]+') do bump(inv, expiry) end
  end
end
bump(bookingKey, expiry)
return expiry
`;

// ARGV: booking_id. Removes every hold of the booking; repeating it changes nothing.
const RELEASE = `
local bookingKey = 'hold:booking:' .. ARGV[1]
local ids = redis.call('SMEMBERS', bookingKey)
for _, id in ipairs(ids) do
  local key = 'hold:' .. id
  local invKeys = redis.call('HGET', key, 'inv_keys')
  if invKeys then
    for inv in string.gmatch(invKeys, '[^,]+') do redis.call('HDEL', inv, id) end
  end
  redis.call('DEL', key)
end
redis.call('DEL', bookingKey)
return #ids
`;

function makeClient(url: string) {
  return createClient({
    url,
    socket: { connectTimeout: 3000, reconnectStrategy: (retries) => Math.min(retries * 100, 1000) },
  });
}

type RedisClient = ReturnType<typeof makeClient>;

function unavailable(error: unknown): never {
  if (error instanceof HoldStoreUnavailableError) throw error;
  console.error("[holds] redis error:", error);
  throw new HoldStoreUnavailableError();
}

function toRecord(hash: Record<string, string>, holdId: string): HoldRecord | null {
  if (!hash.booking_id) return null;
  return {
    holdId,
    bookingId: hash.booking_id,
    roomTypeId: hash.room_type_id,
    quantity: Number(hash.quantity),
    checkIn: hash.check_in,
    checkOut: hash.check_out,
    expiresAt: new Date(Number(hash.expires_at)),
    paymentSessionOpen: hash.payment_session_open === "true",
    status: hash.status as HoldStatus,
  };
}

export function createRedisHoldStore(url: string): HoldStore & { close(): Promise<void> } {
  let client: RedisClient | null = null;
  let connecting: Promise<RedisClient> | null = null;

  async function redis() {
    if (client?.isReady) return client;
    connecting ??= (async () => {
      const created = makeClient(url);
      created.on("error", (error) => console.error("[holds] redis connection:", error.message));
      await created.connect();
      client = created;
      return created;
    })().catch((error) => {
      connecting = null;
      throw error;
    });
    return connecting;
  }

  async function run<T>(callback: (redisClient: RedisClient) => Promise<T>) {
    try {
      return await callback(await redis());
    } catch (error) {
      return unavailable(error);
    }
  }

  async function evalScript(redisClient: RedisClient, script: string, args: (string | number)[]) {
    return (await redisClient.sendCommand(["EVAL", script, "0", ...args.map(String)])) as unknown;
  }

  async function liveInvKeys(redisClient: RedisClient, from: string, to: string) {
    const keys: string[] = [];
    for await (const batch of redisClient.scanIterator({ MATCH: "hold:inv:*", COUNT: 500 })) {
      for (const key of batch) {
        const date = key.slice(key.lastIndexOf(":") + 1);
        if (date >= from && date < to) keys.push(key);
      }
    }
    return keys;
  }

  return {
    async holdAll(request: HoldRequest): Promise<HoldResult> {
      return run(async (redisClient) => {
        const args: (string | number)[] = [request.ttlSeconds * 1000, request.bookingId, request.lines.length];
        for (const line of request.lines) {
          const nights = nightsOf(line.checkIn, line.checkOut);
          args.push(line.holdId, line.roomTypeId, line.quantity, line.checkIn, line.checkOut, nights.length);
          for (const date of nights) args.push(date, line.capacity[date] ?? 0);
        }
        const result = (await evalScript(redisClient, HOLD_ALL, args)) as (number | string)[];
        if (Number(result[0]) === 1) return { ok: true, expiresAt: new Date(Number(result[1])) };
        return {
          ok: false,
          roomTypeId: String(result[1]),
          date: String(result[2]),
          availableRooms: Number(result[3]),
        };
      });
    },

    async checkActive(bookingId: string): Promise<HoldState> {
      return run(async (redisClient) => {
        const ids = await redisClient.sMembers(`hold:booking:${bookingId}`);
        const records: HoldRecord[] = [];
        for (const id of ids) {
          const record = toRecord(await redisClient.hGetAll(`hold:${id}`), id);
          if (record) records.push(record);
        }
        if (!records.length) return { active: false, expiresAt: null, paymentOpen: false, holdIds: [] };
        return {
          active: true,
          expiresAt: new Date(Math.min(...records.map((record) => record.expiresAt.getTime()))),
          paymentOpen: records.some((record) => record.paymentSessionOpen),
          holdIds: records.map((record) => record.holdId),
        };
      });
    },

    async extendTo(bookingId: string, expiresAt: Date) {
      return run(async (redisClient) => {
        const ttl = Math.max(1, expiresAt.getTime() - Date.now());
        return Number(await evalScript(redisClient, EXTEND, [ttl, bookingId])) > 0;
      });
    },

    async release(bookingId: string) {
      await run(async (redisClient) => {
        await evalScript(redisClient, RELEASE, [bookingId]);
      });
    },

    async heldCounts(from: string, to: string) {
      return run(async (redisClient) => {
        const counts = new Map<string, number>();
        for (const key of await liveInvKeys(redisClient, from, to)) {
          const parts = key.match(/^hold:inv:(.+):(\d{4}-\d{2}-\d{2})$/);
          if (!parts) continue;
          const [, roomTypeId, date] = parts;
          const entries = await redisClient.hGetAll(key);
          for (const [holdId, quantity] of Object.entries(entries)) {
            if (await redisClient.exists(`hold:${holdId}`)) {
              const mapKey = heldKey(roomTypeId, date);
              counts.set(mapKey, (counts.get(mapKey) ?? 0) + Number(quantity));
            }
          }
        }
        return counts;
      });
    },

    async activeHolds(from: string, to: string) {
      return run(async (redisClient) => {
        const ids = new Set<string>();
        for (const key of await liveInvKeys(redisClient, from, to)) {
          for (const holdId of Object.keys(await redisClient.hGetAll(key))) ids.add(holdId);
        }
        const records: HoldRecord[] = [];
        for (const id of ids) {
          const record = toRecord(await redisClient.hGetAll(`hold:${id}`), id);
          if (record && record.checkIn < to && record.checkOut > from) records.push(record);
        }
        return records;
      });
    },

    async close() {
      if (client?.isOpen) await client.quit();
      client = null;
      connecting = null;
    },
  };
}
