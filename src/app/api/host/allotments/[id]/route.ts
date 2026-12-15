import { NextResponse } from "next/server";
import { cancelAllotment } from "@/lib/allotments";
import { UUID, guard, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** Cancels an allotment; its nights go back to the room's default stock. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "host", "host-allotment");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_allotment" }, { status: 400 });
  return respond("host/allotments", async () => ({ result: await cancelAllotment({ userId: guarded.user.id, allotmentId: id }) }));
}
