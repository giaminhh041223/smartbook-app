import { NextResponse } from "next/server";
import { answerOffer } from "@/lib/guarantee/rooms";
import { settleRefunds } from "@/lib/payments/service";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** UC-12 steps 3-4: the guest accepts the replacement room, or declines and is refunded. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "customer", "customer-incident-answer");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_incident" }, { status: 400 });
  const body = await readJson(request);
  if (!body || typeof body.accept !== "boolean") return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const accept = body.accept;
  return respond("incidents/answer", async () => {
    const result = await answerOffer({ incidentId: id, customerId: guarded.user.id, accept });
    await settleRefunds(result.refundIds);
    return { result };
  });
}
