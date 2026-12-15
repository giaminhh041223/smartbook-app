import "server-only";
import { dbQuery } from "../db";

export type BatchView = {
  id: string;
  cycle: string;
  status: "DRAFT" | "NEEDS_REVIEW" | "APPROVED" | "PAID";
  summary: Record<string, number>;
  createdAt: string;
  approvedAt: string | null;
};

export type ReconciliationRow = {
  id: string;
  kind: "PAYMENT" | "REFUND";
  ref: string;
  bookingCode: string | null;
  localAmount: number | null;
  gatewayAmount: number | null;
  result: string;
  resolved: boolean;
  note: string | null;
};

export type PayoutRow = {
  id: string;
  payeeType: "PROPERTY" | "PARTNER";
  payee: string;
  gross: number;
  commission: number;
  penalty: number;
  net: number;
  status: string;
  transferRef: string | null;
  cycle: string;
};

const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null);

/** The latest batch of a cycle, its reconciliation rows and its payout lines (V_PayoutPage). */
export async function loadFinance(cycle: string) {
  const batches = await dbQuery<{
    id: string; cycle: string; status: BatchView["status"]; summary: Record<string, number>; created_at: Date; approved_at: Date | null;
  }>(
    "select id, cycle, status, summary, created_at, approved_at from payout_batches where cycle = $1 order by created_at desc limit 1",
    [cycle],
  );
  const batch = batches[0];
  if (!batch) return { batch: null, rows: [] as ReconciliationRow[], lines: [] as PayoutRow[] };
  const rows = await dbQuery<{
    id: string; kind: "PAYMENT" | "REFUND"; ref: string; code: string | null; local_amount: number | null;
    gateway_amount: number | null; result: string; resolved: boolean; note: string | null;
  }>(
    `select r.id, r.kind, r.ref, b.code, r.local_amount, r.gateway_amount, r.result, r.resolved, r.note
     from reconciliation_items r left join bookings b on b.id = r.booking_id
     where r.batch_id = $1 order by (r.result = 'MATCHED'), r.created_at, r.id`,
    [batch.id],
  );
  const lines = await payoutLines("p.batch_id = $1", [batch.id]);
  return {
    batch: {
      id: batch.id, cycle: batch.cycle, status: batch.status, summary: batch.summary,
      createdAt: iso(batch.created_at)!, approvedAt: iso(batch.approved_at),
    } satisfies BatchView,
    rows: rows.map((row) => ({
      id: row.id, kind: row.kind, ref: row.ref, bookingCode: row.code, localAmount: row.local_amount,
      gatewayAmount: row.gateway_amount, result: row.result, resolved: row.resolved, note: row.note,
    })),
    lines,
  };
}

async function payoutLines(where: string, args: unknown[]): Promise<PayoutRow[]> {
  const rows = await dbQuery<{
    id: string; payee_type: "PROPERTY" | "PARTNER"; payee: string; gross_amount: number; commission: number;
    penalty: number; net_amount: number; status: string; transfer_ref: string | null; cycle: string;
  }>(
    `select p.id, p.payee_type, coalesce(h.name, pa.name) as payee, p.gross_amount, p.commission, p.penalty,
            p.net_amount, p.status, p.transfer_ref, p.cycle
     from payouts p
     left join hotels h on h.id = p.hotel_id
     left join partners pa on pa.id = p.partner_id
     where ${where} order by p.payee_type, payee, p.created_at`,
    args,
  );
  return rows.map((row) => ({
    id: row.id, payeeType: row.payee_type, payee: row.payee, gross: row.gross_amount, commission: row.commission,
    penalty: row.penalty, net: row.net_amount, status: row.status, transferRef: row.transfer_ref, cycle: row.cycle,
  }));
}

/** Paid lines of a property owner or a partner, newest first. */
export async function paidPayoutsFor(kind: "hotels" | "partner", ids: string[]) {
  if (!ids.length) return [];
  return payoutLines(
    `p.status = 'PAID' and ${kind === "partner" ? "p.partner_id" : "p.hotel_id"} = any($1::uuid[])`,
    [ids],
  ).then((rows) => rows.sort((a, b) => b.cycle.localeCompare(a.cycle)));
}

export async function recentBatches(limit = 12): Promise<BatchView[]> {
  const rows = await dbQuery<{
    id: string; cycle: string; status: BatchView["status"]; summary: Record<string, number>; created_at: Date; approved_at: Date | null;
  }>(
    "select id, cycle, status, summary, created_at, approved_at from payout_batches order by created_at desc limit $1",
    [limit],
  );
  return rows.map((row) => ({
    id: row.id, cycle: row.cycle, status: row.status, summary: row.summary,
    createdAt: iso(row.created_at)!, approvedAt: iso(row.approved_at),
  }));
}
