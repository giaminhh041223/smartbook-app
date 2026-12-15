import { NextResponse } from "next/server";
import { releaseHold } from "@/lib/frontdesk";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** UC-06 4a: release a hold that has no open payment session. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "host", "host-front-desk");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_booking_id" }, { status: 400 });
  const body = (await readJson(request)) ?? {};
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : null;
  return respond("host/front-desk/release", async () => ({ released: await releaseHold({ hostId: guarded.user.id, bookingId: id, reason }) }));
}
