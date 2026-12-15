import { reconcileCycle } from "@/lib/finance/reconcile";
import { guard, readJson, respond } from "@/lib/transport/api";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** UC-14 steps 1 to 4: reconcile a payout cycle and draft its payouts. */
export async function POST(request: Request) {
  const guarded = await guard(request, "admin", "admin-finance");
  if (!guarded.ok) return guarded.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return respond("admin/finance/reconcile", async () => ({
    run: await reconcileCycle({ cycle: String(body.cycle ?? ""), adminId: guarded.user.id }),
  }));
}
