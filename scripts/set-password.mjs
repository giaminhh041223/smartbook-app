import path from "node:path";
import dotenv from "dotenv";
import { Client } from "pg";
import { randomBytes, scrypt } from "node:crypto";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config();

const connectionString = process.env.DATABASE_URL;
const email = process.env.AUTH_EMAIL;
const password = process.env.AUTH_PASSWORD;
const fullName = process.env.AUTH_NAME || "SmartBook User";
const role = process.env.AUTH_ROLE || "customer";

if (!connectionString) {
  console.error("Thiếu DATABASE_URL trong .env.local");
  process.exit(1);
}
if (!email || !password) {
  console.error("Cần AUTH_EMAIL và AUTH_PASSWORD trong môi trường khi chạy script.");
  process.exit(1);
}
if (password.length < 10) {
  console.error("AUTH_PASSWORD phải dài ít nhất 10 ký tự.");
  process.exit(1);
}
if (!["customer", "host", "admin", "partner"].includes(role)) {
  console.error("AUTH_ROLE phải là customer, host, admin hoặc partner.");
  process.exit(1);
}

function scryptAsync(value, salt, keyLength, options) {
  return new Promise((resolve, reject) => {
    scrypt(value, salt, keyLength, options, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
}

const salt = randomBytes(16);
const derived = await scryptAsync(password, salt, 64, { N: 16_384, r: 8, p: 1 });
const passwordHash = [
  "scrypt",
  16_384,
  8,
  1,
  salt.toString("base64url"),
  derived.toString("base64url"),
].join("$");

const client = new Client({
  connectionString,
  ssl: connectionString.includes("sslmode=") ? undefined : { rejectUnauthorized: false },
});

await client.connect();
try {
  const existing = await client.query(
    "select id, role from users where lower(email) = lower($1) limit 1",
    [email],
  );

  let userId;
  let finalRole;
  if (existing.rows[0]) {
    userId = existing.rows[0].id;
    const updated = await client.query(
      "update users set password_hash = $1 where id = $2 returning role",
      [passwordHash, userId],
    );
    finalRole = updated.rows[0].role;
  } else {
    const inserted = await client.query(
      `insert into users (email, full_name, role, password_hash)
       values ($1, $2, $3, $4) returning id, role`,
      [email.toLowerCase(), fullName, role, passwordHash],
    );
    userId = inserted.rows[0].id;
    finalRole = inserted.rows[0].role;
  }

  if (finalRole === "partner") {
    // A partner account belongs to a transport company: AUTH_PARTNER_ID, or the demo company.
    const partner = await client.query(
      "select id from partners where id::text = $1 or licence_no = 'DEMO-LICENCE-001' order by (id::text = $1) desc limit 1",
      [process.env.AUTH_PARTNER_ID ?? ""],
    );
    if (!partner.rows[0]) throw new Error("Không tìm thấy đối tác vận chuyển để gán (đặt AUTH_PARTNER_ID).");
    await client.query("update users set partner_id = $2 where id = $1", [userId, partner.rows[0].id]);
  }

  await client.query("delete from sessions where user_id = $1", [userId]);
  console.log(`Đã đặt mật khẩu cho ${email} (role: ${finalRole}).`);
} finally {
  await client.end();
}
