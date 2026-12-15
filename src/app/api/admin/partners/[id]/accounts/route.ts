import { NextResponse } from "next/server";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";
import { attachPartnerAccount } from "@/lib/transport/admin";

export const runtime = "nodejs";

/** Gives an existing account the partner role for this company. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "admin", "admin-transport");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_partner" }, { status: 400 });
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return respond("admin/partners/:id/accounts", async () => ({
    account: await attachPartnerAccount(guarded.user.id, id, String(body.email ?? "")),
  }), 201);
}
