import path from "node:path";
import dotenv from "dotenv";
import { Client } from "pg";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config();
const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await client.connect();

const pool = await client.query(`
  select count(distinct h.id)::int as hotels
  from hotels h
  join destinations d on d.id = h.destination_id
  join hotel_amenities ha on ha.hotel_id = h.id
  join amenities a on a.id = ha.amenity_id
  where d.slug = 'da-nang' and a.name = 'Hồ bơi'
`);
console.log("Da Nang hotels with pool:", pool.rows[0]);

const names = await client.query(`
  select a.name, count(*)::int as n
  from hotel_amenities ha join amenities a on a.id = ha.amenity_id
  group by a.name order by n desc
`);
console.log("Amenity counts:", names.rows);

await client.end();
