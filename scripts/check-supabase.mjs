import path from "node:path";
import dotenv from "dotenv";
import { Client } from "pg";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Thiếu DATABASE_URL trong .env.local");
  process.exit(1);
}

const client = new Client({
  connectionString,
  ssl: connectionString.includes("sslmode=") ? undefined : { rejectUnauthorized: false },
});

await client.connect();
const summary = await client.query(`
  select 'hotels' as metric, count(*)::int as value from hotels
  union all select 'hotels_osm', count(*)::int from hotels where source = 'osm'
  union all select 'room_types', count(*)::int from room_types
  union all select 'rate_plans', count(*)::int from rate_plans
  union all select 'reviews', count(*)::int from reviews
  union all select 'bookings', count(*)::int from bookings
  union all select 'host_properties', count(*)::int from host_properties
  union all select 'images_with_credit', count(*)::int from hotel_images where license is not null
`);
console.log("Summary:", Object.fromEntries(summary.rows.map((row) => [row.metric, row.value])));

const latest = await client.query(`
  select code, status, total, created_at
  from bookings
  order by created_at desc
  limit 1
`);
console.log("Latest booking:", latest.rows);

const latestHosts = await client.query(`
  select name, status, created_at
  from host_properties
  order by created_at desc
  limit 3
`);
console.log("Latest host properties:", latestHosts.rows);

const code = process.argv[2];
if (code) {
  const lookup = await client.query(
    "select code, status, total, created_at from bookings where code = $1",
    [code],
  );
  console.log("Booking lookup:", lookup.rows);
}

const osm = await client.query(`
  select name, source_url
  from hotels
  where source = 'osm'
  order by name
  limit 5
`);
console.log("OSM sample:", osm.rows);

const status = await client.query(`
  select status, count(*)::int as count
  from bookings
  group by status
  order by count desc
`);
console.log("Bookings by status:", status.rows);

await client.end();
