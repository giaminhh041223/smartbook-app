import { NextResponse } from "next/server";
import { resolveDiscrepancy } from "@/lib/finance/reconcile";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** UC-14 3a: the admin has dealt with a transaction that did not match. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "admin", "admin-finance");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_item" }, { status: 400 });
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const note = typeof body.note === "string" ? body.note : "";
  return respond("admin/finance/discrepancies", async () => ({
    item: await resolveDiscrepancy({ itemId: id, adminId: guarded.user.id, note }),
  }));
}
