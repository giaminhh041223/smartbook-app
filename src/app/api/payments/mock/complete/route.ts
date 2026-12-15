import { NextResponse } from "next/server";
import { getGateway } from "@/lib/payments";
import { recordMockPayment } from "@/lib/payments/mock-ledger";
import { handlePaymentNotification } from "@/lib/payments/service";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";

// The "bank" side of the mock gateway: the guest presses Pay or Cancel, and this route
// delivers the signed notification exactly as the VNPay IPN would. It exists only while
// the mock gateway is active, and the notification must carry the signed token.
export async function POST(request: Request) {
  const gateway = getGateway();
  if (gateway.name !== "mock") return NextResponse.json({ error: "not_found" }, { status: 404 });

  const wantsJson = (request.headers.get("content-type") ?? "").includes("application/json");
  let params: Record<string, string> = {};
  try {
    if (wantsJson) {
      const body = (await request.json()) as Record<string, unknown>;
      params = Object.fromEntries(Object.entries(body).map(([key, value]) => [key, String(value)]));
    } else {
      const form = await request.formData();
      params = Object.fromEntries([...form].map(([key, value]) => [key, String(value)]));
    }
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const notification = gateway.verifyNotification(params);
  if (!notification) return NextResponse.json({ error: "invalid_signature" }, { status: 400 });

  // The bank writes its own record before it tells SmartBook, as a real bank would.
  await recordMockPayment(notification);
  const result = await handlePaymentNotification(notification);
  if (wantsJson) return NextResponse.json({ result });
  return NextResponse.redirect(`${SITE_URL}/api/payments/return?ref=${encodeURIComponent(notification.txnRef)}`, 303);
}
