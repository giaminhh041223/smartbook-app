import { NextResponse } from "next/server";
import { findAlternatives } from "@/lib/guarantee/rooms";
import { UUID, guard, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** UC-12 step 2: comparable or better rooms for the same dates, nearest first. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "admin", "admin-incident-alt");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_incident" }, { status: 400 });
  return respond("admin/incidents/alternatives", async () => ({ alternatives: await findAlternatives(id) }));
}
