import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { GatewayTransaction, PaymentGateway, PaymentNotification, RefundRequest, RefundResult, TransactionQuery } from "./types";

// A stand-in for the VNPay sandbox. It follows the same flow (payment URL, signed
// notification, refund API) so the whole booking logic can be exercised, demonstrated
// and tested without merchant credentials or a public callback URL.

export type MockConfig = {
  secret: string;
  /** Page that shows the fake bank, for example https://example/payment/mock */
  pageUrl: string;
  /** Test hook: refund calls fail while this returns true. */
  failRefunds?: () => boolean;
  /** The simulated bank's own records, which reconciliation compares with ours. */
  ledger?: MockLedger;
};

export interface MockLedger {
  recordRefund(entry: { requestId: string; txnRef: string; amount: number }): Promise<void>;
  list(from: Date, to: Date): Promise<GatewayTransaction[]>;
}

export function mockToken(secret: string, txnRef: string, amount: number) {
  return createHmac("sha256", secret).update(`${txnRef}|${amount}`).digest("hex");
}

export function mockTokenValid(secret: string, txnRef: string, amount: number, token: string) {
  const expected = Buffer.from(mockToken(secret, txnRef, amount));
  const actual = Buffer.from(token);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function createMockGateway(config: MockConfig): PaymentGateway {
  return {
    name: "mock",

    createPaymentUrl({ txnRef, amount, returnUrl }) {
      const query = new URLSearchParams({
        ref: txnRef,
        amount: String(amount),
        token: mockToken(config.secret, txnRef, amount),
        return: returnUrl,
      });
      return `${config.pageUrl}?${query}`;
    },

    verifyNotification(params): PaymentNotification | null {
      const amount = Number(params.amount);
      if (!params.ref || !Number.isFinite(amount) || !params.token) return null;
      if (!mockTokenValid(config.secret, params.ref, amount, params.token)) return null;
      return {
        txnRef: params.ref,
        providerTxnId: params.providerTxnId || `MOCK-${randomUUID().slice(0, 12)}`,
        amount,
        success: params.result === "success",
        responseCode: params.result === "success" ? "00" : "24",
      };
    },

    async refund(request: RefundRequest): Promise<RefundResult> {
      if (config.failRefunds?.()) return { ok: false, error: "mock refund unavailable" };
      await config.ledger?.recordRefund({ requestId: request.requestId, txnRef: request.txnRef, amount: request.amount });
      return { ok: true, providerRef: `MOCKRF-${request.requestId.slice(0, 12)}` };
    },

    async listTransactions(query: TransactionQuery) {
      return config.ledger ? config.ledger.list(query.from, query.to) : [];
    },
  };
}
