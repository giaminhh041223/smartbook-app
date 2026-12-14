// Runs the SmartBook request handlers against disposable, synthetic PostgreSQL.
// The session and framework boundaries are test doubles; no .env, network, or
// actual Supabase instance is used. Run: node scripts/test-demo-flow.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { PGlite } from "@electric-sql/pglite";
import ts from "typescript";

function load(path, imports = {}) {
  const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const { outputText, diagnostics } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  assert.equal(diagnostics.length, 0, path);
  const exports = {};
  runInNewContext(outputText, {
    exports,
    console,
    process: { env: { DATABASE_URL: "memory-only", NODE_ENV: "test" } },
    require(name) {
      assert.ok(Object.hasOwn(imports, name), path + " unexpected import: " + name);
      return imports[name];
    },
  }, { filename: path });
  return exports;
}

const pg = new PGlite();
try {
  await pg.exec("create role anon nologin; create role authenticated nologin;");
  const migrationFolder = new URL("../supabase/migrations/", import.meta.url);
  for (const file of readdirSync(migrationFolder).filter((name) => /^\d+.*\.sql$/.test(name)).sort()) {
    await pg.exec(readFileSync(new URL(file, migrationFolder), "utf8"));
  }
  await pg.query(
    "insert into destinations (slug, name, region, lat, lng) values ($1, $2, $3, 16, 108)",
    ["fixture-city", "Fixture City", "Fixture Region"],
  );

  async function createUser(label, role) {
    const email = label + "@example.invalid";
    const result = await pg.query(
      "insert into users (email, full_name, role) values ($1, $2, $3) returning id",
      [email, "Fixture " + label, role],
    );
    return { id: result.rows[0].id, role, email };
  }
  const host = await createUser("host", "host");
  const admin = await createUser("admin", "admin");
  const guest = await createUser("guest", "customer");
  const other = await createUser("other", "customer");

  let session = host;
  const db = load("src/lib/db.ts", {
    "server-only": {},
    pg: { Pool: class { query(sql, args) { return pg.query(sql, args); } } },
  });
  const testDb = { ...db, withTransaction: (callback) => pg.transaction(callback) };
  const format = load("src/lib/format.ts");
  const booking = load("src/lib/booking.ts", { "server-only": {}, "./format": format });
  const shared = {
    "next/server": { NextResponse: Response },
    "node:crypto": { randomUUID },
    "@/lib/db": testDb,
    "@/lib/auth-server": { getSessionUser: async () => session },
    "@/lib/request": { clientIp: () => "fixture", originAllowed: () => true },
    "@/lib/rate-limit": { rateLimit: () => ({ allowed: true }) },
  };
  const onboarding = load("src/app/api/host-properties/route.ts", {
    ...shared, "@/lib/slug": load("src/lib/slug.ts"),
  });
  const approval = load("src/app/api/admin/host-properties/[id]/route.ts", shared);
  const reserve = load("src/app/api/bookings/route.ts", {
    ...shared, "@/lib/format": format, "@/lib/booking": booking,
  });
  const cancellation = load("src/app/api/bookings/[id]/cancel/route.ts", {
    ...shared, "@/lib/format": format, "@/lib/booking": booking,
  });
  const send = (method, body) => new Request("https://example.invalid", {
    method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const parameter = (id) => ({ params: Promise.resolve({ id }) });
  async function expectStatus(responsePromise, status) {
    const response = await responsePromise;
    const payload = await response.json();
    assert.equal(response.status, status, JSON.stringify(payload));
    return payload;
  }

  const { property } = await expectStatus(onboarding.POST(send("POST", {
    name: "Fixture Courtyard", city: "fixture-city", address: "100 Fixture Lane",
    description: "Synthetic test listing", type: "hotel", images: ["/images/hero.jpg"],
    rooms: [{ name: "Fixture Double", price: 450000, inventory: 2, maxGuests: 2 }],
    pets: true,
  })), 201);
  assert.equal(property.status, "in_review");

  const listing = (await testDb.dbQuery(
    "select h.id, rt.id as room_id from hotels h join room_types rt on rt.hotel_id = h.id where h.slug = $1",
    [property.hotelSlug],
  ))[0];
  assert.ok(listing);
  const checkIn = format.addDaysISO(format.todayISO(), 30);
  const checkOut = format.addDaysISO(checkIn, 2);
  const search = () => db.getAvailableHotelPrices(checkIn, checkOut, 2, 3);
  assert.equal((await search()).has(listing.id), false, "draft hidden in search");

  session = admin;
  await expectStatus(approval.PATCH(send("PATCH", { action: "approve" }), parameter(property.id)), 200);
  const calendar = load("src/app/api/host-calendar/route.ts", { ...shared, "@/lib/format": format });
  session = host;
  await expectStatus(calendar.POST(send("POST", {
    roomTypeId: listing.room_id, date: checkIn, available: false,
  })), 200);
  assert.equal((await search()).has(listing.id), false, "host can close a night");
  await expectStatus(calendar.POST(send("POST", {
    roomTypeId: listing.room_id, date: checkIn, available: true,
  })), 200);
  session = guest;
  assert.equal((await search()).get(listing.id), 450000);
  assert.equal((await db.getHotelFull(property.hotelSlug)).policies.pets, "Được phép", "published pet policy");

  const { booking: receipt } = await expectStatus(reserve.POST(send("POST", {
    hotelId: listing.id, roomTypeId: listing.room_id, rooms: 2, guests: 3, checkIn, checkOut,
    guestName: "Fixture Guest", guestEmail: guest.email,
    idempotencyKey: "fixture-booking-key",
  })), 201);
  assert.equal(receipt.rooms, 2);
  assert.equal(receipt.nights, 2);
  assert.equal(receipt.roomTotal, 1800000);
  assert.equal((await search()).has(listing.id), false, "two booked rooms exhaust inventory");

  const { getBookingConfirmation } = load("src/lib/booking-confirmation.ts", {
    "server-only": {},
    "./auth-server": { requireUser: async () => { assert.ok(session); return session; } },
    "./db": testDb,
  });
  const reopened = await getBookingConfirmation(receipt.code);
  assert.equal(reopened?.code, receipt.code, "owner can reopen without browser storage");
  assert.equal(reopened?.rooms, 2);
  session = other;
  assert.equal(await getBookingConfirmation(receipt.code), null, "another customer has no confirmation");

  session = guest;
  await expectStatus(cancellation.POST(send("POST", { reason: "fixture" }), parameter(receipt.id)), 200);
  assert.equal((await getBookingConfirmation(receipt.code))?.status, "cancelled");
  assert.equal((await db.getRoomAvailability(listing.id, checkIn, checkOut))[listing.room_id], 2);
  assert.equal((await search()).get(listing.id), 450000, "cancellation releases both rooms");
  console.log("PASS SmartBook synthetic demo flow: submit, approve, find, book two rooms, reopen, cancel and release");
} finally {
  await pg.close();
}
