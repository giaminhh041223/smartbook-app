import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const chromePath = "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe";
const url = process.argv[2] ?? "http://localhost:3000/search?destination=da-nang&checkin=2028-02-10&checkout=2028-02-12";
const width = Number(process.argv[3] ?? 390);
const height = Number(process.argv[4] ?? 844);
const screenshotPath = process.argv[5];
const port = 9334;
const userDataDir = "C:\\Users\\ADMIN\\.qoder\\tmp\\chrome-debug-p6";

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
    url,
  ],
  { stdio: "ignore", detached: false },
);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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
    }, 20_000);
  });
}

await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", {
  width,
  height,
  deviceScaleFactor: 1,
  mobile: width < 768,
});
await send("Page.reload", { ignoreCache: false });
await delay(5000);

const expression = `(() => {
  const vw = innerWidth;
  const all = [...document.querySelectorAll('body *')].map((el) => {
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName,
      cls: String(el.className).slice(0, 90),
      left: Math.round(r.left),
      right: Math.round(r.right),
      width: Math.round(r.width),
      text: (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 45),
    };
  });
  const overflow = all.filter((x) => x.right > vw + 1 || x.left < -1).slice(0, 25);
  const headerButtons = [...document.querySelectorAll('header button')].map((el) => {
    const r = el.getBoundingClientRect();
    return { label: el.getAttribute('aria-label'), left: Math.round(r.left), right: Math.round(r.right), display: getComputedStyle(el).display };
  });
  return JSON.stringify({
    vw,
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    headerButtons,
    overflow,
  });
})()`;

const evaluated = await send("Runtime.evaluate", {
  expression,
  returnByValue: true,
  awaitPromise: true,
});
console.log(evaluated.result?.value);

if (screenshotPath) {
  const screenshot = await send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: false,
  });
  writeFileSync(screenshotPath, Buffer.from(screenshot.data, "base64"));
  console.log("screenshot", screenshotPath);
}

socket.close();
chrome.kill();
