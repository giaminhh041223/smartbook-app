import { NextResponse } from "next/server";
import { getGateway } from "@/lib/payments";
import { handlePaymentNotification } from "@/lib/payments/service";

export const runtime = "nodejs";

// VNPay calls this URL (IPN) with a GET after every payment attempt, and again when we do
// not answer. The answer codes are the ones VNPay documents; "02" tells it the order is
// already confirmed so it stops retrying.
function answer(code: string, message: string) {
  return NextResponse.json({ RspCode: code, Message: message });
}

export async function GET(request: Request) {
  try {
    const gateway = getGateway();
    if (gateway.name !== "vnpay") return answer("99", "VNPay is not configured");

    const params = Object.fromEntries(new URL(request.url).searchParams);
    const notification = gateway.verifyNotification(params);
    if (!notification) return answer("97", "Invalid signature");

    const result = await handlePaymentNotification(notification);
    switch (result.status) {
      case "order_not_found":
        return answer("01", "Order not found");
      case "invalid_amount":
        return answer("04", "Invalid amount");
      case "duplicate":
        return answer("02", "Order already confirmed");
      default:
        return answer("00", "Confirm Success");
    }
  } catch (error) {
    console.error("[api/payments/ipn] failed:", error);
    // Not "00": VNPay retries until the callback is handled.
    return answer("99", "Unknown error");
  }
}
