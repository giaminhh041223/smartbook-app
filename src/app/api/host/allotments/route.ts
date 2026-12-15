import { NextResponse } from "next/server";
import { declareAllotment } from "@/lib/allotments";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** BR-08: the host declares how many rooms SmartBook may sell on a range of nights. */
export async function POST(request: Request) {
  const guarded = await guard(request, "host", "host-allotment");
  if (!guarded.ok) return guarded.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const roomTypeId = String(body.roomTypeId ?? "");
  if (!UUID.test(roomTypeId)) return NextResponse.json({ error: "invalid_room" }, { status: 400 });
  return respond("host/allotments", async () => ({
    allotment: await declareAllotment({
      userId: guarded.user.id,
      roomTypeId,
      startDate: String(body.startDate ?? ""),
      endDate: String(body.endDate ?? ""),
      rooms: Number(body.rooms),
      note: typeof body.note === "string" ? body.note : null,
    }),
  }), 201);
}
