import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { BookingError } from "@/lib/booking";
import { runNotifications } from "@/lib/notifications";
import { runMaintenance } from "@/lib/payments/service";

export const runtime = "nodejs";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Hold timer (C_HoldTimer, UC-08) plus payment recovery and refund retries. A scheduler calls this every minute or so; the
// bookings pages also run the same sweep lazily.
export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const maintenance = await runMaintenance();
    const notifications = await runNotifications().catch((error) => {
      console.error("[api/internal/hold-sweep] notifications failed:", error);
      return null;
    });
    return NextResponse.json({ ...maintenance, notifications });
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json({ error: error.code }, { status: error.status });
    }
    console.error("[api/internal/hold-sweep] failed:", error);
    return NextResponse.json({ error: "sweep_failed" }, { status: 500 });
  }
}
