import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const hotels = JSON.parse(
  readFileSync(fileURLToPath(new URL("../src/data/hotels.json", import.meta.url)), "utf8"),
);
const sample = hotels[0];
const room = sample.rooms[0];

function futureDate(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const checkIn = futureDate(10);
const checkOut = futureDate(12);

let passed = 0;
let failed = 0;

async function request(path, init = {}) {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
  return { response, body: await response.text() };
}

async function test(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
    passed += 1;
  } catch (error) {
    console.error(`FAIL  ${name}\n      ${error.message}`);
    failed += 1;
  }
}

function json(body) {
  return { "Content-Type": "application/json", body: JSON.stringify(body) };
}

function bookingBody(overrides = {}) {
  return {
    hotelId: sample.id,
    roomTypeId: room.id,
    checkIn,
    checkOut,
    guests: 2,
    rooms: 1,
    guestName: "Smoke Tester",
    guestEmail: "smoke@smartbook.test",
    ...overrides,
  };
}

await test("home returns 200", async () => {
  const { response } = await request("/");
  assert.equal(response.status, 200);
});

await test("search returns 200", async () => {
  const { response, body } = await request(`/search?checkin=${checkIn}&checkout=${checkOut}`);
  assert.equal(response.status, 200);
  assert.match(body, /kết quả/i);
});

await test("search sanitizes malformed dates and numeric params", async () => {
  const { response, body } = await request(
    "/search?checkin=2026-99-99&checkout=bad&adults=0&children=99&rooms=999&page=-4&rating=99",
  );
  assert.equal(response.status, 200);
  assert.doesNotMatch(body, /RangeError|Invalid time value/);
  assert.match(body, /kết quả/i);
});

await test("hotel detail returns 200", async () => {
  const { response, body } = await request(
    `/hotel/${sample.slug}?checkin=${checkIn}&checkout=${checkOut}`,
  );
  assert.equal(response.status, 200);
  assert.match(body, /Xem tất cả/);
});

await test("unknown hotel returns 404", async () => {
  const { response } = await request("/hotel/does-not-exist");
  assert.equal(response.status, 404);
});

await test("unknown booking hotel returns 404", async () => {
  const { response } = await request("/booking/does-not-exist?room=nope");
  assert.equal(response.status, 404);
});

await test("invalid room returns 404", async () => {
  const { response } = await request(`/booking/${sample.slug}?room=nope`);
  assert.equal(response.status, 404);
});

await test("missing room redirects to hotel rooms", async () => {
  const { response } = await request(`/booking/${sample.slug}`);
  assert.equal(response.status, 307);
  assert.match(response.headers.get("location") ?? "", /#rooms$/);
});

await test("valid booking page requires login", async () => {
  const { response } = await request(
    `/booking/${sample.slug}?room=${room.id}&qty=1&checkin=${checkIn}&checkout=${checkOut}`,
  );
  assert.equal(response.status, 307);
  assert.match(response.headers.get("location") ?? "", /\/login\?next=/);
});

await test("host, admin and account require login", async () => {
  for (const path of ["/host", "/admin", "/account"]) {
    const { response } = await request(path);
    assert.equal(response.status, 307, `${path} should redirect`);
    assert.match(response.headers.get("location") ?? "", /\/login\?next=/, `${path} target`);
  }
});

await test("login page returns 200", async () => {
  const { response, body } = await request("/login");
  assert.equal(response.status, 200);
  assert.match(body, /Đăng nhập/);
});

await test("legal privacy page returns 200", async () => {
  const { response } = await request("/legal/privacy");
  assert.equal(response.status, 200);
});

await test("forbidden page returns 200", async () => {
  const { response } = await request("/forbidden");
  assert.equal(response.status, 200);
});

await test("unknown route returns 404", async () => {
  const { response } = await request("/route-that-does-not-exist");
  assert.equal(response.status, 404);
});

await test("auth/me returns null user without session", async () => {
  const { response, body } = await request("/api/auth/me");
  assert.equal(response.status, 200);
  assert.equal(JSON.parse(body).user, null);
});

await test("bookings API requires a session", async () => {
  const { response, body } = await request("/api/bookings", {
    method: "POST",
    ...json(bookingBody()),
  });
  assert.equal(response.status, 401);
  assert.match(body, /unauthorized/);
});

await test("host properties API requires a session", async () => {
  const { response, body } = await request("/api/host-properties", {
    method: "POST",
    ...json({
      name: "Smoke Property",
      type: "hotel",
      address: "123 Test Street",
      city: "Đà Nẵng",
      rooms: [{ name: "Standard", price: 1000000, inventory: 2 }],
    }),
  });
  assert.equal(response.status, 401);
  assert.match(body, /unauthorized/);
});

await test("auth APIs reject cross-site origin", async () => {
  const { response } = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
    body: JSON.stringify({ email: "a@b.com", password: "whatever123" }),
  });
  assert.equal(response.status, 403);
});

await test("register rejects weak password", async () => {
  const { response, body } = await request("/api/auth/register", {
    method: "POST",
    ...json({ fullName: "Smoke Tester", email: "smoke-weak@smartbook.test", password: "short" }),
  });
  assert.equal(response.status, 400);
  assert.match(body, /weak_password/);
});

await test("login rejects wrong credentials", async () => {
  const { response, body } = await request("/api/auth/login", {
    method: "POST",
    ...json({ email: "nobody@smartbook.test", password: "not-the-password" }),
  });
  assert.equal(response.status, 401);
  assert.match(body, /invalid_credentials/);
});

await test("security headers are present", async () => {
  const { response } = await request("/");
  assert.match(response.headers.get("content-security-policy") ?? "", /default-src 'self'/);
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-powered-by"), null);
});

const email = process.env.SMOKE_EMAIL;
const password = process.env.SMOKE_PASSWORD;
if (email && password) {
  let cookie = "";

  await test("authenticated login sets an HttpOnly session cookie", async () => {
    const { response } = await request("/api/auth/login", {
      method: "POST",
      ...json({ email, password }),
    });
    assert.equal(response.status, 200);
    const setCookie = response.headers.getSetCookie().find((item) => item.startsWith("smartbook_session="));
    assert.ok(setCookie, "session cookie missing");
    assert.match(setCookie, /HttpOnly/i);
    cookie = setCookie.split(";")[0];
  });

  await test("authenticated session reaches account", async () => {
    const { response, body } = await request("/account", { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    assert.match(body, /Đặt phòng của tôi/);
  });

  await test("authenticated booking validation still returns 400", async () => {
    const { response, body } = await request("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify(bookingBody({ checkIn: "2026-99-99", checkOut: "2026-10-10" })),
    });
    assert.equal(response.status, 400);
    assert.match(body, /invalid_dates/);
  });

  await test("authenticated user can log out", async () => {
    const { response } = await request("/api/auth/logout", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(response.status, 204);
  });
}

console.log(`\n${passed} passed, ${failed} failed (base ${BASE})`);
if (failed > 0) process.exitCode = 1;
