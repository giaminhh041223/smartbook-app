import { NextResponse } from "next/server";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";
import { updateFare } from "@/lib/transport/admin";

export const runtime = "nodejs";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "admin", "admin-transport");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_route" }, { status: 400 });
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return respond("admin/route-fares/:id", async () => ({ fare: await updateFare(guarded.user.id, id, body) }));
}
