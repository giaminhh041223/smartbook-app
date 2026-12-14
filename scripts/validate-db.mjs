import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = process.cwd();
const schema = fs.readFileSync(path.join(root, "supabase", "migrations", "0001_schema.sql"), "utf8");
const seed = fs.readFileSync(path.join(root, "supabase", "seed.sql"), "utf8");

const db = new PGlite();
await db.exec(schema);
console.log("Schema OK");
await db.exec(seed);
console.log("Seed OK");

const tables = [
  "destinations",
  "amenities",
  "hotels",
  "hotel_images",
  "hotel_amenities",
  "room_types",
  "rate_plans",
  "reviews",
  "users",
  "bookings",
  "host_properties",
  "host_rooms",
  "calendar_days",
  "promotions",
  "genius_tiers",
];

for (const table of tables) {
  const result = await db.query(`select count(*)::int as count from ${table}`);
  console.log(`${table}: ${result.rows[0].count}`);
}

const sample = await db.query(`
  select h.name, h.rating, h.price_from, count(r.id)::int as reviews
  from hotels h left join reviews r on r.hotel_id = h.id
  group by h.id order by h.rating desc limit 3
`);
console.log("Top rated sample:", sample.rows);

const revenue = await db.query(`
  select status, count(*)::int as bookings, sum(total)::bigint as gross
  from bookings group by status order by bookings desc
`);
console.log("Bookings by status:", revenue.rows);

await db.close();
