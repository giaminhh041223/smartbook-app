import { NextResponse } from "next/server";
import { approveBatch, leaveForReview } from "@/lib/finance/payouts";
import { FinanceError } from "@/lib/finance/policy";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** UC-14 steps 5 and 6: approve a draft batch (simulated transfer) or leave it for review. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "admin", "admin-finance");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_batch" }, { status: 400 });
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const adminId = guarded.user.id;
  return respond("admin/finance/batches", async () => {
    switch (String(body.action ?? "")) {
      case "approve":
        return { batch: await approveBatch({ batchId: id, adminId }) };
      case "review":
        return { batch: await leaveForReview({ batchId: id, adminId }) };
      default:
        throw new FinanceError("invalid_action", 400);
    }
  });
}
