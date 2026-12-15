import "server-only";
import { dbQuery } from "../db";
import type { MockLedger } from "./mock";
import type { PaymentNotification } from "./types";

// The mock gateway's own books, kept in the database next to ours so that two processes
// (the web app and a test) see the same "bank". Reconciliation compares them with the
// payments and refunds SmartBook recorded itself.

/** The bank side of a payment: called when the fake bank page reports a result. */
export async function recordMockPayment(notification: PaymentNotification) {
  await dbQuery(
    `insert into mock_gateway_ledger (kind, ref, txn_ref, provider_txn_id, amount, status)
     values ('PAYMENT', $1, $1, $2, $3, $4)
     on conflict do nothing`,
    [notification.txnRef, notification.providerTxnId, notification.amount, notification.success ? "SUCCESS" : "FAILED"],
  );
}

export function createDbLedger(): MockLedger {
  return {
    async recordRefund({ requestId, txnRef, amount }) {
      await dbQuery(
        `insert into mock_gateway_ledger (kind, ref, txn_ref, amount, status)
         values ('REFUND', $1, $2, $3, 'SUCCESS')
         on conflict do nothing`,
        [requestId, txnRef, amount],
      );
    },
    async list(from, to) {
      const rows = await dbQuery<{ kind: "PAYMENT" | "REFUND"; ref: string; amount: number; status: string; provider_txn_id: string | null }>(
        `select kind, ref, amount, status, provider_txn_id from mock_gateway_ledger
         where created_at >= $1 and created_at < $2 order by created_at`,
        [from, to],
      );
      return rows.map((row) => ({
        kind: row.kind,
        ref: row.ref,
        amount: row.amount,
        success: row.status === "SUCCESS",
        providerTxnId: row.provider_txn_id ?? undefined,
      }));
    },
  };
}
