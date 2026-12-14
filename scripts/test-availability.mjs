// node scripts/test-availability.mjs — isolated, synthetic PostgreSQL fixtures only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { PGlite } from "@electric-sql/pglite";
import ts from "typescript";

// Exercise the application functions, not a copy of the SQL. Restrict imports to
// explicit test doubles; neither pg, Next nor any local environment file is loaded.
function load(name, imports = {}) {
  const source = readFileSync(new URL(`../src/lib/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    process: { env: { DATABASE_URL: "memory-only", NODE_ENV: "test" } },
    require(id) {
      assert.ok(Object.hasOwn(imports, id), `Unexpected import: ${id}`);
      return imports[id];
    },
  }, { filename: `${name}.ts` });
  return exports;
}

const pg = new PGlite();
try {
  const format = load("format");
  const { reserveRoom } = load("booking", { "server-only": {}, "./format": format });
  const { getAvailableHotelPrices, getRoomAvailability } = load("db", {
    "server-only": {},
    pg: { Pool: class { query(sql, args) { return pg.query(sql, args); } } },
  });

  await pg.exec(`
    create table hotels(id text primary key, status text);
    create table room_types(id text primary key, hotel_id text, price int, rooms_left smallint,
                            max_guests smallint, tax_rate numeric, refundable boolean);
    create table calendar_days(room_type_id text, date date, available boolean, inventory smallint);
    create table bookings(room_type_id text, check_in date, check_out date, rooms smallint, status text);
    insert into hotels values
      ('main','live'), ('closed','live'), ('dual','live'), ('paused','paused'), ('draft','draft');
    insert into room_types values
      ('r','main',100,2,2,.13,true), ('c','closed',50,2,2,.13,true),
      ('cheap','dual',50,2,2,.13,true), ('larger','dual',100,2,3,.13,true),
      ('p','paused',5,2,2,.13,true), ('d','draft',5,2,2,.13,true);
    insert into calendar_days values
      ('c','2027-01-02',false,2), ('cheap','2027-01-02',false,0), ('r','2027-01-04',false,0);
    insert into bookings values
      ('r','2027-01-02','2027-01-03',1,'confirmed'), ('r','2027-01-01','2027-01-02',2,'cancelled');
  `);

  const start = "2027-01-01";
  const end = "2027-01-04";
  const prices = await getAvailableHotelPrices(start, end, 1, 2);
  assert.equal(prices.has("closed"), false, "a closed middle night blocks the stay");
  assert.equal(prices.get("dual"), 100, "only eligible rooms set the minimum price");
  assert.equal(prices.get("main"), 100, "checkout day and cancelled reservations are excluded");
  assert.equal(prices.has("paused"), false);
  assert.equal(prices.has("draft"), false);
  assert.equal((await getAvailableHotelPrices(start, end, 2, 3)).has("main"), false);
  assert.equal((await getAvailableHotelPrices(start, start, 1, 2)).size, 0);
  const group = await getAvailableHotelPrices(start, end, 1, 3);
  assert.equal(group.has("main"), false, "room capacity matters");
  assert.equal(group.get("dual"), 100);
  assert.equal((await getRoomAvailability("closed", start, end)).c, 0, "closure overrides stale inventory");
  assert.equal((await getRoomAvailability("main", start, end)).r, 1);

  const reserve = (hotel, room, qty) =>
    pg.transaction((tx) => reserveRoom(tx, hotel, room, start, end, qty, 2));
  assert.equal((await reserve("main", "r", 1)).nights, 3);
  await assert.rejects(reserve("paused", "p", 1), { code: "room_not_found", status: 404 });
  await assert.rejects(reserve("draft", "d", 1), { code: "room_not_found", status: 404 });
  await assert.rejects(reserve("main", "r", 2), { code: "not_available", status: 409 });
  await assert.rejects(reserve("closed", "c", 1), { code: "not_available", status: 409 });

  const sample = { slug: "gone", name: "Demo", destination: { name: "Đà Nẵng", slug: "da-nang" } };
  const catalog = load("data", {
    "@/data/hotels.json": { default: [sample] },
    "./db": {
      hasDatabase: () => true,
      getHotelFull: async () => null,
      getHotelSummaries: async () => [],
    },
  });
  assert.equal((await catalog.loadHotels()).length, 0, "empty database result is authoritative");
  assert.equal(await catalog.loadHotelBySlug("gone"), undefined, "do not restore an unpublished listing");
  const { defaultSearchQuery, filterHotels } = load("search", { "./format": format });
  assert.equal(filterHotels([sample], { ...defaultSearchQuery(), destination: "Da Nang" }).length, 1);
  console.log("PASS  availability, capacity, listing status and destination matching");
} finally {
  await pg.close();
}
