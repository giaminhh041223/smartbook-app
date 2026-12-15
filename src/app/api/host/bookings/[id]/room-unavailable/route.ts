import { NextResponse } from "next/server";
import { reportDoubleBooked } from "@/lib/guarantee/rooms";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** UC-12 step 1: the property reports that the room of a confirmed booking is not available. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "host", "host-room-unavailable");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_booking_id" }, { status: 400 });
  const body = (await readJson(request)) ?? {};
  const itemId = typeof body.itemId === "string" && UUID.test(body.itemId) ? body.itemId : null;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : null;
  return respond("host/room-unavailable", async () => ({
    incident: await reportDoubleBooked({ bookingId: id, actor: { id: guarded.user.id, role: "host" }, itemId, note }),
  }), 201);
}
