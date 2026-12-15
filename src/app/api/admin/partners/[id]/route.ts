import { NextResponse } from "next/server";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";
import { updatePartner } from "@/lib/transport/admin";

export const runtime = "nodejs";

/** Updates the partner; activate, pause or end the partnership (UC-11 1a, 1b). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "admin", "admin-transport");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_partner" }, { status: 400 });
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return respond("admin/partners/:id", async () => ({ partner: await updatePartner(guarded.user.id, id, body) }));
}
