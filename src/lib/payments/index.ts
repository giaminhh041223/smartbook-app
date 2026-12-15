import "server-only";
import { SITE_URL } from "../site";
import { createMockGateway } from "./mock";
import { createDbLedger } from "./mock-ledger";
import { type PaymentGateway, PaymentError } from "./types";
import { createVnpayGateway } from "./vnpay";

export * from "./types";

const globalGateway = globalThis as typeof globalThis & { __smartbookGateway?: PaymentGateway };

/**
 * VNPay when VNPAY_TMN_CODE and VNPAY_HASH_SECRET are set. Without them, local
 * development uses the mock gateway. Production refuses to take payments unless a
 * gateway is configured; PAYMENT_PROVIDER=mock turns the mock on there for a demo.
 */
export function getGateway(): PaymentGateway {
  if (globalGateway.__smartbookGateway) return globalGateway.__smartbookGateway;
  const env = process.env;
  const wanted = env.PAYMENT_PROVIDER;
  const hasVnpay = Boolean(env.VNPAY_TMN_CODE && env.VNPAY_HASH_SECRET);
  const allowMock = wanted === "mock" || (!wanted && env.NODE_ENV !== "production" && !hasVnpay);

  let gateway: PaymentGateway;
  if (wanted !== "mock" && hasVnpay) {
    gateway = createVnpayGateway({
      tmnCode: env.VNPAY_TMN_CODE!,
      hashSecret: env.VNPAY_HASH_SECRET!,
      paymentUrl: env.VNPAY_PAYMENT_URL ?? "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
      apiUrl: env.VNPAY_API_URL ?? "https://sandbox.vnpayment.vn/merchant_webapi/api/transaction",
    });
  } else if (allowMock) {
    const secret = env.MOCK_PAYMENT_SECRET ?? (env.NODE_ENV === "production" ? "" : "smartbook-dev-mock-secret");
    if (!secret) throw new PaymentError("payment_not_configured", 503);
    gateway = createMockGateway({ secret, pageUrl: `${SITE_URL}/payment/mock`, ledger: createDbLedger() });
  } else {
    throw new PaymentError("payment_not_configured", 503);
  }
  globalGateway.__smartbookGateway = gateway;
  return gateway;
}

export function mockSecret() {
  return process.env.MOCK_PAYMENT_SECRET ?? (process.env.NODE_ENV === "production" ? "" : "smartbook-dev-mock-secret");
}
