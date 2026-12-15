import { NextResponse } from "next/server";
import { UUID, guard, respond } from "@/lib/transport/api";
import { removeFleetItem } from "@/lib/transport/admin";

export const runtime = "nodejs";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "partner", "partner-fleet");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_id" }, { status: 400 });
  return respond("partner/vehicles", async () => {
    await removeFleetItem(guarded.partnerId!, "vehicle", id);
    return { removed: id };
  });
}
