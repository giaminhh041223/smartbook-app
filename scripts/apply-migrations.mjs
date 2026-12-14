import fs from "node:fs";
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

const dir = path.join(process.cwd(), "supabase", "migrations");
const files = fs
  .readdirSync(dir)
  .filter((file) => file.endsWith(".sql"))
  .sort();

if (files.length === 0) {
  console.error("Không tìm thấy migration.");
  process.exit(1);
}

const client = new Client({
  connectionString,
  ssl: connectionString.includes("sslmode=") ? undefined : { rejectUnauthorized: false },
});

await client.connect();
try {
  await client.query("begin");
  for (const file of files) {
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    process.stdout.write(`Applying ${file}… `);
    await client.query(sql);
    console.log("OK");
  }
  await client.query("commit");
  console.log("Migrations committed.");
} catch (error) {
  await client.query("rollback").catch(() => {});
  console.error("\nMigration failed; rolled back:", error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
