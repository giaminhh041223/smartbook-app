import { NextResponse } from "next/server";
import { guard, readJson, respond } from "@/lib/transport/api";
import { createPartner } from "@/lib/transport/admin";

export const runtime = "nodejs";

/** UC-11 step 1: a new transport partner. */
export async function POST(request: Request) {
  const guarded = await guard(request, "admin", "admin-transport");
  if (!guarded.ok) return guarded.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return respond("admin/partners", async () => ({ partner: await createPartner(guarded.user.id, body) }), 201);
}
