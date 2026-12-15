// Reconciliation, payouts and reports through the running app (report UC-13, UC-14): the admin
// reconciles a past cycle, approves the payout, and the host sees the reports. The data is
// dated in 2025 so that it stays apart from anything else in the test database. Needs a running
// server and a test database. Run:
//   BASE_URL=... SMOKE_EMAIL=... SMOKE_PASSWORD=... SMARTBOOK_DEMO_ADMIN_EMAIL=...
//   SMARTBOOK_DEMO_ADMIN_PASSWORD=... DATABASE_URL=... node scripts/test-finance-flow.mjs
import assert from "node:assert/strict";
import { randomBytes, randomUUID, scrypt } from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import { Client } from "pg";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config();

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const guestEmail = process.env.SMOKE_EMAIL;
const guestPassword = process.env.SMOKE_PASSWORD;
const adminEmail = process.env.SMARTBOOK_DEMO_ADMIN_EMAIL;
const adminPassword = process.env.SMARTBOOK_DEMO_ADMIN_PASSWORD;
const connectionString = process.env.DATABASE_URL;
if (!guestEmail || !guestPassword || !adminEmail || !adminPassword || !connectionString) {
  console.error("Cần SMOKE_*, SMARTBOOK_DEMO_ADMIN_* và DATABASE_URL.");
  process.exit(1);
}

const run = Date.now();
const hostEmail = `fin-${run}@example.invalid`;
const hostPassword = `Fin-${run}-pw`;
const db = new Client({
  connectionString,
  ssl: connectionString.includes("sslmode=") ? undefined : { rejectUnauthorized: false },
});

function hashPassword(value) {
  const salt = randomBytes(16);
  return new Promise((resolve, reject) => {
    scrypt(value, salt, 64, { N: 16_384, r: 8, p: 1 }, (error, key) => {
      if (error) reject(error);
      else resolve(["scrypt", 16_384, 8, 1, salt.toString("base64url"), key.toString("base64url")].join("$"));
    });
  });
}

async function login(email, password) {
  const response = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200, `login failed for ${email}`);
  const cookie = (response.headers.getSetCookie().find((item) => item.startsWith("smartbook_session=")) ?? "").split(";")[0];
  assert.ok(cookie, "session cookie missing");
  return cookie;
}

const session = (cookie) => async (pathname, init = {}) => {
  const response = await fetch(`${BASE}${pathname}`, {
    redirect: "manual",
    ...init,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let data = {};
  try { data = JSON.parse(text); } catch { /* an HTML page */ }
  return { response, data, text };
};
const post = (body) => ({ method: "POST", body: JSON.stringify(body) });
const REDIRECT = [302, 303, 307, 308];

const made = { users: [], hotels: [], bookings: [], batches: [] };
const CYCLE = "2025-03-W1"; // 1 to 7 March 2025
try {
  await db.connect();
  const guest = session(await login(guestEmail, guestPassword));
  const admin = session(await login(adminEmail, adminPassword));
  const anonymous = session(null);

  // ------------------------------------------------------------ fixtures
  const destination = (await db.query("select id, lat, lng from destinations order by slug limit 1")).rows[0];
  const hotelId = (await db.query(
    `insert into hotels (slug, name, destination_id, type, stars, rating, address, lat, lng, description, price_from, original_price_from)
     values ($1, $2, $3, 'hotel', 3, 8, 'x', $4, $5, 'x', 100000, 100000) returning id`,
    [`e2e-fin-${run}`, `E2E Finance ${run}`, destination.id, destination.lat, destination.lng])).rows[0].id;
  made.hotels.push(hotelId);
  const roomId = (await db.query(
    `insert into room_types (hotel_id, name, size_m2, bed, price, original_price, rooms_left, max_guests, tax_rate, refundable)
     values ($1, 'Fin', 20, 'Double', 1000000, 1000000, 3, 2, 0.1, true) returning id`, [hotelId])).rows[0].id;
  const hostId = (await db.query(
    "insert into users (email, full_name, role, password_hash) values ($1, 'E2E Finance', 'host', $2) returning id",
    [hostEmail, await hashPassword(hostPassword)])).rows[0].id;
  made.users.push(hostId);
  await db.query("insert into host_properties (host_id, hotel_id, name, type, address, city, status) values ($1, $2, 'E2E', 'hotel', 'a', 'b', 'live')", [hostId, hotelId]);
  const host = session(await login(hostEmail, hostPassword));

  // A paid, finished stay of 1,100,000 (1,000,000 + 10% tax) with a matching line at the "bank".
  const booking = (await db.query(
    `insert into bookings (code, hotel_id, room_type_id, check_in, check_out, nights, guests, rooms, room_total, tax_total, total,
                           status, guest_name, guest_email, channel)
     values ($1, $2, $3, '2025-03-02', '2025-03-03', 1, 2, 1, 1000000, 100000, 1100000, 'completed', 'E2E Guest', 'g@example.invalid', 'ONLINE')
     returning id`, [`FIN${run}`.slice(0, 12), hotelId, roomId])).rows[0].id;
  made.bookings.push(booking);
  await db.query(
    `insert into booking_items (booking_id, item_type, room_type_id, check_in, check_out, quantity, unit_price, line_total, tax_total, status)
     values ($1, 'ROOM', $2, '2025-03-02', '2025-03-03', 1, 1000000, 1000000, 100000, 'COMPLETED')`, [booking, roomId]);
  const txn = `FIN-${run}`;
  await db.query(
    `insert into payments (booking_id, provider, txn_ref, provider_txn_id, amount, status, paid_at, settlement, created_at)
     values ($1, 'mock', $2, $3, 1100000, 'SUCCESS', '2025-03-01T03:00:00Z', 'applied', '2025-03-01T03:00:00Z')`, [booking, txn, `P-${txn}`]);
  await db.query(
    `insert into mock_gateway_ledger (kind, ref, txn_ref, provider_txn_id, amount, status, created_at)
     values ('PAYMENT', $1, $1, $2, 1100000, 'SUCCESS', '2025-03-01T03:00:00Z')`, [txn, `P-${txn}`]);

  // ------------------------------------------------------------ access control
  assert.ok(REDIRECT.includes((await anonymous("/admin/finance")).response.status), "the finance page needs a login");
  assert.ok(REDIRECT.includes((await guest("/admin/finance")).response.status), "a guest cannot open the finance page");
  assert.ok(REDIRECT.includes((await host("/admin/reports")).response.status), "a host cannot open the admin report");
  assert.equal((await guest("/api/admin/finance/reconcile", post({ cycle: CYCLE }))).response.status, 403);
  assert.equal((await host("/api/admin/finance/reconcile", post({ cycle: CYCLE }))).response.status, 403);
  assert.equal((await anonymous("/api/admin/finance/reconcile", post({ cycle: CYCLE }))).response.status, 401);
  assert.equal((await host(`/api/admin/finance/batches/${randomUUID()}`, post({ action: "approve" }))).response.status, 403);
  console.log("PASS  finance routes check the role");

  // ------------------------------------------------------------ UC-14
  assert.equal((await admin("/api/admin/finance/reconcile", post({ cycle: "nope" }))).data.error, "invalid_cycle");
  assert.equal((await admin("/api/admin/finance/reconcile", post({ cycle: "2999-01-W1" }))).data.error, "cycle_not_ended");
  const ran = await admin("/api/admin/finance/reconcile", post({ cycle: CYCLE }));
  assert.equal(ran.response.status, 200, JSON.stringify(ran.data));
  const run1 = ran.data.run;
  made.batches.push(run1.batchId);
  assert.equal(run1.matched, 1);
  assert.equal(run1.discrepancies, 0);
  const lineCount = Number((await db.query("select count(*)::int as n from payouts where batch_id = $1 and hotel_id = $2", [run1.batchId, hotelId])).rows[0].n);
  assert.equal(lineCount, 1);
  const line = (await db.query("select gross_amount, commission, penalty, net_amount, status from payouts where batch_id = $1 and hotel_id = $2", [run1.batchId, hotelId])).rows[0];
  assert.deepEqual([line.gross_amount, line.commission, line.penalty, line.net_amount, line.status], [1_100_000, 110_000, 0, 990_000, "DRAFT"]);
  const page = await admin(`/admin/finance?cycle=${CYCLE}`);
  // The cycle select only offers the latest cycles, so the page falls back to the newest one.
  assert.equal(page.response.status, 200);
  assert.match(page.text, /cycle-select/);
  console.log("PASS  UC-14: the cycle is reconciled and the property's payout is 90% of the room value");

  assert.equal((await admin(`/api/admin/finance/batches/${run1.batchId}`, post({ action: "nope" }))).data.error, "invalid_action");
  assert.equal((await admin("/api/admin/finance/batches/not-an-id", post({ action: "approve" }))).response.status, 400);
  const held = await admin(`/api/admin/finance/batches/${run1.batchId}`, post({ action: "review" }));
  assert.equal(held.data.batch.status, "NEEDS_REVIEW");
  const approved = await admin(`/api/admin/finance/batches/${run1.batchId}`, post({ action: "approve" }));
  assert.equal(approved.response.status, 200, JSON.stringify(approved.data));
  assert.equal(approved.data.batch.status, "PAID");
  const again = await admin(`/api/admin/finance/batches/${run1.batchId}`, post({ action: "approve" }));
  assert.equal(again.data.batch.reused, true, "approving twice pays once");
  const paid = (await db.query("select status, transfer_ref from payouts where batch_id = $1 and hotel_id = $2", [run1.batchId, hotelId])).rows[0];
  assert.equal(paid.status, "PAID");
  assert.match(paid.transfer_ref, /^SIM-\d{8}-[0-9A-Z]{8}$/);
  const told = await db.query("select payload from notification_outbox where template = 'payout_paid' and recipient = $1", [hostEmail]);
  assert.equal(told.rows.length, 1, "the property owner is told once");
  assert.equal(told.rows[0].payload.net, 990_000);
  assert.equal((await db.query("select reconciled from payments where txn_ref = $1", [txn])).rows[0].reconciled, true);
  const second = await admin("/api/admin/finance/reconcile", post({ cycle: CYCLE }));
  made.batches.push(second.data.run.batchId);
  assert.equal(second.data.run.lines, 0, "a paid stay is not paid again");
  console.log("PASS  UC-14: approval pays by simulated transfer exactly once");

  // ------------------------------------------------------------ UC-13
  const everything = "from=2025-03-01&to=2025-03-31";
  const report = await host(`/host/reports?${everything}`);
  assert.equal(report.response.status, 200);
  assert.match(report.text, /1\.100\.000/, "the host sees the revenue");
  assert.match(report.text, /990\.000/, "the host sees the payout");
  assert.doesNotMatch(report.text, /report-empty/);
  const empty = await host("/host/reports?from=2024-01-01&to=2024-01-31");
  assert.equal(empty.response.status, 200);
  assert.match(empty.text, /report-empty/, "UC-13 2a: a period without data gives an empty report");
  const clamped = await host("/host/reports?from=2000-01-01&to=2025-03-31");
  assert.equal(clamped.response.status, 200, "an oversized period is cut instead of failing");
  const garbage = await host("/host/reports?from=zzz&to=%27");
  assert.equal(garbage.response.status, 200, "a malformed period falls back to the default");
  const adminPage = await admin(`/admin/reports?${everything}`);
  assert.equal(adminPage.response.status, 200);
  assert.match(adminPage.text, /stat-commission/);
  const partnerEmail = `fin-partner-${run}@example.invalid`;
  made.users.push((await db.query(
    "insert into users (email, full_name, role, password_hash, partner_id) values ($1, 'E2E Partner', 'partner', $2, '00000000-0000-4000-8000-0000000000a1') returning id",
    [partnerEmail, await hashPassword(hostPassword)])).rows[0].id);
  const partner = session(await login(partnerEmail, hostPassword));
  const partnerPage = await partner(`/partner/reports?${everything}`);
  assert.equal(partnerPage.response.status, 200);
  assert.match(partnerPage.text, /stat-ontime/);
  assert.match((await partner("/partner/reports?from=2024-01-01&to=2024-01-31")).text, /report-empty/);
  console.log("PASS  UC-13: reports show the period, an empty one, and tolerate bad ranges");
  console.log("\nFinance flow passed.");
} finally {
  try {
    if (made.bookings.length) {
      await db.query("update booking_items set payout_id = null where booking_id = any($1::uuid[])", [made.bookings]);
    }
    await db.query("delete from payouts where hotel_id = any($1::uuid[])", [made.hotels]);
    if (made.batches.length) await db.query("delete from payout_batches where id = any($1::uuid[])", [made.batches]);
    await db.query("delete from mock_gateway_ledger where ref like $1", [`FIN-${run}%`]);
    if (made.bookings.length) {
      await db.query("delete from notification_outbox where booking_id = any($1::uuid[]) or recipient = $2", [made.bookings, hostEmail]);
      await db.query("delete from payments where booking_id = any($1::uuid[])", [made.bookings]);
      await db.query("delete from bookings where id = any($1::uuid[])", [made.bookings]);
    }
    if (made.hotels.length) {
      await db.query("delete from host_properties where hotel_id = any($1::uuid[])", [made.hotels]);
      await db.query("delete from hotels where id = any($1::uuid[])", [made.hotels]);
    }
    if (made.users.length) await db.query("delete from users where id = any($1::uuid[])", [made.users]);
  } catch (error) {
    console.warn("cleanup incomplete:", error.message);
  }
  await db.end().catch(() => undefined);
}
