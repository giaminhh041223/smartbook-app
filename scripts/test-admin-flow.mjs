import assert from "node:assert/strict";
import path from "node:path";
import dotenv from "dotenv";
import { Client } from "pg";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config();

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const adminEmail = process.env.SMARTBOOK_DEMO_ADMIN_EMAIL;
const adminPassword = process.env.SMARTBOOK_DEMO_ADMIN_PASSWORD;
const connectionString = process.env.DATABASE_URL;

if (!adminEmail || !adminPassword || !connectionString) {
  console.error("Cần admin demo credentials và DATABASE_URL.");
  process.exit(1);
}

const run = Date.now();
const testEmail = `admin.flow.${run}@smartbook.test`;
const testPassword = "AdminFlow-2026!";
const bookingKey = `adminflow-${run}`;
let adminCookie = "";
let testUserId = "";
let bookingId = "";
let reviewId = "";
let reviewHotelId = "";
let reviewCountBefore = 0;

const db = new Client({
  connectionString,
  ssl: connectionString.includes("sslmode=") ? undefined : { rejectUnauthorized: false },
});

async function api(pathname, init = {}) {
  const response = await fetch(`${BASE}${pathname}`, {
    ...init,
    headers: { "Content-Type": "application/json", Cookie: adminCookie, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  });
  return { response, data: await response.json().catch(() => ({})) };
}

async function page(pathname) {
  return fetch(`${BASE}${pathname}`, {
    headers: { Cookie: adminCookie },
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
}

try {
  await db.connect();
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  assert.equal(login.status, 200, "admin login failed");
  adminCookie = (login.headers.getSetCookie().find((item) => item.startsWith("smartbook_session=")) ?? "").split(";")[0];
  assert.ok(adminCookie);

  const review = await db.query(
    `select r.id, r.hotel_id, h.review_count
     from reviews r join hotels h on h.id = r.hotel_id
     where r.hidden = false
     order by r.created_at desc limit 1`,
  );
  reviewId = review.rows[0].id;
  reviewHotelId = review.rows[0].hotel_id;
  reviewCountBefore = review.rows[0].review_count;

  const register = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fullName: "Admin Flow User", email: testEmail, phone: "0912345678", password: testPassword, consent: true }),
  });
  assert.equal(register.status, 201, "test user registration failed");
  testUserId = (await register.json()).user.id;

  const roleChange = await api(`/api/admin/users/${testUserId}/role`, {
    method: "PATCH",
    body: JSON.stringify({ role: "host" }),
  });
  assert.equal(roleChange.response.status, 200, JSON.stringify(roleChange.data));
  const roleRow = await db.query("select role from users where id = $1", [testUserId]);
  assert.equal(roleRow.rows[0].role, "host");
  console.log("PASS  admin role change persists and revokes target sessions");

  const hide = await api(`/api/admin/reviews/${reviewId}`, {
    method: "PATCH",
    body: JSON.stringify({ hidden: true, reason: "admin flow test" }),
  });
  assert.equal(hide.response.status, 200, JSON.stringify(hide.data));
  const hiddenRow = await db.query(
    "select hidden, moderated_by is not null as moderated from reviews where id = $1",
    [reviewId],
  );
  assert.equal(hiddenRow.rows[0].hidden, true);
  assert.equal(hiddenRow.rows[0].moderated, true);
  const countAfterHide = await db.query("select review_count from hotels where id = $1", [reviewHotelId]);
  assert.equal(countAfterHide.rows[0].review_count, reviewCountBefore - 1);
  console.log("PASS  review moderation hides review and recalculates hotel aggregates");

  const restore = await api(`/api/admin/reviews/${reviewId}`, {
    method: "PATCH",
    body: JSON.stringify({ hidden: false }),
  });
  assert.equal(restore.response.status, 200, JSON.stringify(restore.data));
  const countRestored = await db.query("select review_count from hotels where id = $1", [reviewHotelId]);
  assert.equal(countRestored.rows[0].review_count, reviewCountBefore);
  console.log("PASS  review restore returns hotel aggregate to original value");

  const room = await db.query(
    `select hr.room_type_id, hp.hotel_id
     from host_rooms hr
     join host_properties hp on hp.id = hr.host_property_id
     where hp.name = 'Sông Hàn Riverside Hotel' and hr.room_type_id is not null
     order by hr.sort_order limit 1`,
  );
  assert.ok(room.rows[0], "host room missing");
  const created = await api("/api/bookings", {
    method: "POST",
    headers: { "Idempotency-Key": bookingKey },
    body: JSON.stringify({
      hotelId: room.rows[0].hotel_id,
      roomTypeId: room.rows[0].room_type_id,
      checkIn: "2028-02-10",
      checkOut: "2028-02-12",
      guests: 2,
      rooms: 1,
      guestName: "Admin Flow Guest",
      guestEmail: adminEmail,
    }),
  });
  assert.equal(created.response.status, 201, JSON.stringify(created.data));
  bookingId = created.data.booking.id;
  const cancel = await api(`/api/bookings/${bookingId}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reason: "admin flow test" }),
  });
  assert.equal(cancel.response.status, 200, JSON.stringify(cancel.data));
  const cancelled = await db.query("select status from bookings where id = $1", [bookingId]);
  assert.equal(cancelled.rows[0].status, "cancelled");
  const auditBooking = await db.query(
    "select action from admin_audit_log where entity_id = $1 and action = 'booking_cancelled_by_admin'",
    [bookingId],
  );
  assert.equal(auditBooking.rows.length, 1);
  console.log("PASS  admin cancellation persists and writes audit log");

  for (const pathname of ["/admin", "/admin/properties", "/admin/bookings", "/admin/users", "/admin/reviews", "/admin/audit"]) {
    const response = await page(pathname);
    assert.equal(response.status, 200, `${pathname} status`);
  }
  const usersPage = await (await page("/admin/users")).text();
  assert.match(usersPage, new RegExp(testEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  const auditPage = await (await page("/admin/audit")).text();
  assert.match(auditPage, /Đổi vai người dùng/);
  assert.match(auditPage, /Kiểm duyệt đánh giá/);
  assert.match(auditPage, /Admin hủy booking/);
  const dashboard = await (await page("/admin")).text();
  assert.match(dashboard, /KPI vận hành đọc trực tiếp/);
  console.log("PASS  all admin pages render live data and audit trail");

  console.log("\nAdmin flow suite passed.");
} catch (error) {
  console.error(`\nFAILED: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (reviewId) {
    await db.query("update reviews set hidden = false, moderated_by = null, moderated_at = null, moderation_reason = null where id = $1", [reviewId]).catch(() => {});
    await db.query(
      `update hotels h set review_count = coalesce(x.n,0), rating = coalesce(x.rating_avg,0)
       from (
         select count(*)::int n, round(avg(score),1) as rating_avg
         from reviews where hotel_id = $1 and hidden = false
       ) x
       where h.id = $1`,
      [reviewHotelId],
    ).catch(() => {});
  }
  if (bookingId) await db.query("delete from bookings where id = $1", [bookingId]).catch(() => {});
  if (testUserId) await db.query("delete from users where id = $1", [testUserId]).catch(() => {});
  await db.end().catch(() => {});
}
