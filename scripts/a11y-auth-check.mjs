import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import { Client } from "pg";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config();

const chromePath = "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe";
const origin = process.env.BASE_URL ?? "http://localhost:3000";
const hostEmail = process.env.SMOKE_EMAIL;
const adminEmail = process.env.SMARTBOOK_DEMO_ADMIN_EMAIL;
const port = 9336;
const userDataDir = "C:\\Users\\ADMIN\\.qoder\\tmp\\chrome-a11y-auth-p6";
const width = Number(process.argv[2] ?? 1440);
const height = Number(process.argv[3] ?? 1000);
const axeSource = readFileSync(
  path.join(process.cwd(), "node_modules", "axe-core", "axe.min.js"),
  "utf8",
);

const db = new Client({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes("sslmode=") ? undefined : { rejectUnauthorized: false },
});
await db.connect();

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

async function createSession(email) {
  const user = await db.query("select id from users where email = $1", [email]);
  if (!user.rows[0]) throw new Error(`Missing user ${email}`);
  const token = randomBytes(32).toString("base64url");
  await db.query(
    `insert into sessions (user_id, token_hash, expires_at)
     values ($1, $2, now() + interval '1 hour')`,
    [user.rows[0].id, hashToken(token)],
  );
  return token;
}

const hostToken = await createSession(hostEmail);
const adminToken = await createSession(adminEmail);

const property = await db.query(
  `select hp.id, hp.hotel_id, hr.room_type_id, h.slug
   from host_properties hp
   join host_rooms hr on hr.host_property_id = hp.id
   join hotels h on h.id = hp.hotel_id
   where hp.host_id = (select id from users where email = $1)
   order by hp.created_at desc, hr.sort_order limit 1`,
  [hostEmail],
);
const propertyId = property.rows[0]?.id;
const roomTypeId = property.rows[0]?.room_type_id;
const hotelSlug = property.rows[0]?.slug;

const hostPaths = [
  "/account",
  "/host",
  "/host/properties",
  "/host/onboarding",
  "/host/calendar",
  "/host/reservations",
  "/host/analytics",
];
if (propertyId) hostPaths.push(`/host/properties/${propertyId}`);
if (roomTypeId && hotelSlug) {
  hostPaths.push(
    `/booking/${hotelSlug}?room=${roomTypeId}&qty=1&checkin=2028-02-10&checkout=2028-02-12&adults=2&children=0`,
  );
}
const adminPaths = [
  "/admin",
  "/admin/properties",
  "/admin/bookings",
  "/admin/users",
  "/admin/reviews",
  "/admin/audit",
];

const chrome = spawn(
  chromePath,
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ],
  { stdio: "ignore", detached: false },
);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getTarget() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json`);
      const targets = await response.json();
      const page = targets.find((target) => target.type === "page");
      if (page?.webSocketDebuggerUrl) return page;
    } catch {
      // Chrome is still starting.
    }
    await delay(250);
  }
  throw new Error("Chrome debugging target unavailable");
}

const target = await getTarget();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});

let nextId = 1;
const pending = new Map();
socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (!message.id) return;
  const waiter = pending.get(message.id);
  if (!waiter) return;
  pending.delete(message.id);
  waiter.resolve(message.result);
});

function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`${method} timed out`));
      }
    }, 30_000);
  });
}

await send("Page.enable");
await send("Runtime.enable");
await send("Network.enable");
await send("Emulation.setDeviceMetricsOverride", {
  width,
  height,
  deviceScaleFactor: 1,
  mobile: width < 768,
});

async function setSession(token) {
  await send("Network.setCookie", {
    name: "smartbook_session",
    value: token,
    url: origin,
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  });
}

async function audit(pathname) {
  await send("Page.navigate", { url: `${origin}${pathname}` });
  await delay(3000);
  const layout = await send("Runtime.evaluate", {
    expression: `(() => {
      const vw = innerWidth;
      const wide = [...document.querySelectorAll('body *')]
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            tag: el.tagName,
            cls: String(el.className).slice(0, 80),
            width: Math.round(r.width),
            left: Math.round(r.left),
            right: Math.round(r.right),
          };
        })
        .sort((a, b) => b.width - a.width)
        .slice(0, 12);
      return JSON.stringify({ vw, sw: document.documentElement.scrollWidth, wide });
    })()`,
    returnByValue: true,
  });
  const metrics = JSON.parse(layout.result?.value ?? "{}");
  await send("Runtime.evaluate", { expression: axeSource, returnByValue: false });
  const result = await send("Runtime.evaluate", {
    expression: `(async () => {
      const result = await axe.run(document, {
        resultTypes: ['violations'],
        runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] },
      });
      return JSON.stringify(result.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        nodes: violation.nodes.slice(0, 5).map((node) => ({
          target: node.target,
          html: node.html.slice(0, 160),
        })),
      })));
    })()`,
    returnByValue: true,
    awaitPromise: true,
  });
  const violations = JSON.parse(result.result?.value ?? "[]");
  console.log(
    `\n${pathname} — ${violations.length} violation(s) · viewport ${metrics.vw}/${metrics.sw}${metrics.sw > metrics.vw ? " OVERFLOW" : ""}`,
  );
  if (metrics.vw !== width) {
    console.log("  widest elements:", JSON.stringify(metrics.wide));
  }
  for (const violation of violations) {
    console.log(`  [${violation.impact}] ${violation.id}: ${violation.help}`);
    for (const node of violation.nodes) {
      console.log(`    ${JSON.stringify(node.target)} ${node.html.replace(/\s+/g, " ").slice(0, 130)}`);
    }
  }
  return violations.length;
}

let total = 0;
try {
  await setSession(hostToken);
  for (const pathname of hostPaths) total += await audit(pathname);
  await setSession(adminToken);
  for (const pathname of adminPaths) total += await audit(pathname);
} finally {
  const hashes = [hashToken(hostToken), hashToken(adminToken)];
  await db.query("delete from sessions where token_hash = any($1::text[])", [hashes]);
  await db.end();
  socket.close();
  chrome.kill();
}

console.log(`\nTotal violation groups: ${total}`);
