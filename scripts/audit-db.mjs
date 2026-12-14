import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { Client } from "pg";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("missing DATABASE_URL");
  process.exit(1);
}

const client = new Client({
  connectionString,
  ssl: connectionString.includes("sslmode=") ? undefined : { rejectUnauthorized: false },
});
await client.connect();

const scalar = async (sql, params = []) => {
  const result = await client.query(sql, params);
  return result.rows[0];
};

const report = {};

report.counts = {};
for (const table of [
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
]) {
  report.counts[table] = (await scalar(`select count(*)::int as n from ${table}`)).n;
}

report.sources = (await client.query("select source, count(*)::int as n from hotels group by source order by source")).rows;
report.bookingStatus = (await client.query("select status, count(*)::int as n from bookings group by status order by n desc")).rows;

report.integrity = {
  bookingsMissingHotel: (await scalar("select count(*)::int as n from bookings b left join hotels h on h.id = b.hotel_id where h.id is null")).n,
  bookingsMissingRoom: (await scalar("select count(*)::int as n from bookings b left join room_types r on r.id = b.room_type_id where r.id is null")).n,
  bookingsInvalidDates: (await scalar("select count(*)::int as n from bookings where check_in >= check_out")).n,
  bookingsInvalidTotals: (await scalar("select count(*)::int as n from bookings where total <> room_total + tax_total")).n,
  bookingsWithoutUser: (await scalar("select count(*)::int as n from bookings where user_id is null")).n,
  hotelReviewCountMismatch: (
    await scalar(`select count(*)::int as n from (
      select h.id from hotels h left join reviews r on r.hotel_id = h.id
      group by h.id, h.review_count
      having h.review_count <> count(r.id)
    ) x`)
  ).n,
  hotelPriceFromMismatch: (
    await scalar(`select count(*)::int as n from hotels h
      join (select hotel_id, min(price) as min_price from room_types group by hotel_id) r
      on r.hotel_id = h.id
      where h.price_from <> r.min_price`)
  ).n,
  imageCreditMissing: (await scalar("select count(*)::int as n from hotel_images where license is null or source_url is null or author is null")).n,
  hostPropertyWithoutRoom: (await scalar("select count(*)::int as n from host_properties p left join host_rooms r on r.host_property_id = p.id where r.id is null")).n,
  negativeInventory: (await scalar("select count(*)::int as n from room_types where rooms_left < 0")).n,
};

const imageRows = await client.query("select distinct url from hotel_images");
report.images = {
  distinct: imageRows.rows.length,
  missingOnDisk: imageRows.rows
    .map((row) => row.url)
    .filter((url) => url.startsWith("/") && !fs.existsSync(path.join(process.cwd(), "public", url))),
};

report.rls = (await client.query(`
  select tablename, policyname, cmd, roles::text, qual, with_check
  from pg_policies
  where schemaname = 'public'
  order by tablename, policyname
`)).rows;

report.roles = (await client.query("select role, count(*)::int as n from users group by role order by role")).rows;

console.log(JSON.stringify(report, null, 2));
await client.end();
