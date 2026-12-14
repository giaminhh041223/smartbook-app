import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { Client } from "pg";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config();

const root = process.cwd();
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error(
    [
      "Thiếu DATABASE_URL.",
      "Tạo file .env.local trong smartbook-app/ với dòng:",
      "DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres",
      "Lấy chuỗi này ở Supabase Dashboard → Connect → Session pooler.",
      "Không gửi mật khẩu qua chat; chỉ lưu trong .env.local.",
    ].join("\n"),
  );
  process.exit(1);
}

const migrationsDir = path.join(root, "supabase", "migrations");
const schemaPath = path.join(migrationsDir, "0001_schema.sql");
const seedPath = path.join(root, "supabase", "seed.sql");
const schema = fs.readFileSync(schemaPath, "utf8");
const seed = fs.readFileSync(seedPath, "utf8");
const laterMigrations = fs
  .readdirSync(migrationsDir)
  .filter((file) => file.endsWith(".sql") && file !== "0001_schema.sql")
  .sort();

function splitSql(sql) {
  const statements = [];
  let current = "";
  let inSingle = false;
  let inDollar = false;
  let inLineComment = false;
  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    if (inLineComment) {
      current += char;
      if (char === "\n") inLineComment = false;
      continue;
    }
    if (!inSingle && !inDollar && char === "-" && sql[i + 1] === "-") {
      inLineComment = true;
      current += "--";
      i += 1;
      continue;
    }
    if (!inDollar && char === "'") {
      if (inSingle && sql[i + 1] === "'") {
        current += "''";
        i += 1;
        continue;
      }
      inSingle = !inSingle;
      current += char;
      continue;
    }
    if (!inSingle && char === "$" && sql[i + 1] === "$") {
      inDollar = !inDollar;
      current += "$$";
      i += 1;
      continue;
    }
    if (!inSingle && !inDollar && char === ";") {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = "";
      continue;
    }
    current += char;
  }
  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

const client = new Client({
  connectionString,
  ssl: connectionString.includes("sslmode=") ? undefined : { rejectUnauthorized: false },
});

console.log("Connecting to Supabase/Postgres…");
await client.connect();
console.log("Connected. Running schema…");
await client.query(schema);
console.log("Schema OK. Seeding data…");

const statements = splitSql(seed);
let executed = 0;
for (const statement of statements) {
  if (!statement.trim()) continue;
  await client.query(statement);
  executed += 1;
  if (executed % 20 === 0 || executed === statements.length) {
    console.log(`  ${executed}/${statements.length} statements`);
  }
}

for (const file of laterMigrations) {
  console.log(`Applying ${file}…`);
  await client.query(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
}

const tables = [
  "destinations",
  "amenities",
  "hotels",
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
console.log("Import complete. Row counts:");
for (const table of tables) {
  const result = await client.query(`select count(*)::int as count from ${table}`);
  console.log(`  ${table}: ${result.rows[0].count}`);
}

await client.end();
