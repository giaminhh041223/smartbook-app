// Hold timer (C_HoldTimer, UC-08) for a long-running server (`next start`): every 30
// seconds, bookings whose hold ran out are marked EXPIRED, successful payments that
// were not settled are completed, refunds the gateway turned down are retried, and queued e-mails and
// SMS are sent with the pickup and check-in reminders. On serverless hosting, call
// POST /api/internal/hold-sweep from a scheduler instead.
const SWEEP_EVERY_MS = 30_000;

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL) return;
  const timer = globalThis as typeof globalThis & { __smartbookSweep?: ReturnType<typeof setInterval> };
  if (timer.__smartbookSweep) return;

  const { runMaintenance } = await import("./lib/payments/service");
  const { runNotifications } = await import("./lib/notifications");
  timer.__smartbookSweep = setInterval(() => {
    runMaintenance().catch((error) => console.error("[hold-timer] sweep failed:", error));
    runNotifications().catch((error) => console.error("[notifications] run failed:", error));
  }, SWEEP_EVERY_MS);
  timer.__smartbookSweep.unref();
}
