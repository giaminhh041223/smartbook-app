import { NextResponse } from "next/server";
import { addToWaitlist } from "@/lib/frontdesk";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** UC-06 4b: a guest waits for a room that is held by someone who is paying. */
export async function POST(request: Request) {
  const guarded = await guard(request, "host", "host-front-desk");
  if (!guarded.ok) return guarded.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const roomTypeId = String(body.roomTypeId ?? "");
  if (!UUID.test(roomTypeId)) return NextResponse.json({ error: "invalid_room" }, { status: 400 });
  return respond("host/front-desk/waitlist", async () => ({
    entry: await addToWaitlist({
      hostId: guarded.user.id,
      roomTypeId,
      checkIn: String(body.checkIn ?? ""),
      checkOut: String(body.checkOut ?? ""),
      quantity: Number(body.quantity ?? 1),
      guestName: String(body.guestName ?? ""),
      guestPhone: String(body.guestPhone ?? ""),
    }),
  }), 201);
}
