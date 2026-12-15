import { NextResponse } from "next/server";
import { kioskCheckIn } from "@/lib/kiosk";
import { guard, readJson, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** BR-12: the guest enters the booking code at the kiosk of the property. */
export async function POST(request: Request) {
  const guarded = await guard(request, "host", "host-kiosk");
  if (!guarded.ok) return guarded.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return respond("host/kiosk", async () => ({
    checkIn: await kioskCheckIn({ hostId: guarded.user.id, code: String(body.code ?? "") }),
  }));
}
