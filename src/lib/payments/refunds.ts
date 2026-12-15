import type { PoolClient } from "pg";

export type RefundKind = "cancellation" | "unfulfillable" | "guarantee" | "compensation";

/**
 * Records a refund against a successful payment, inside the caller's transaction, so a
 * cancellation and its refund are saved together. The amount is capped by what the
 * payment still has left; nothing is sent to the gateway here.
 */
export async function recordRefund(
  client: Pick<PoolClient, "query">,
  input: { paymentId: string; bookingId: string; amount: number; kind: RefundKind; reason: string; incidentId?: string },
) {
  const payment = await client.query<{ amount: number; refunded: number }>(
    `select p.amount,
            coalesce((select sum(r.amount) from refunds r
                      where r.payment_id = p.id and r.status <> 'NOT_REQUIRED'), 0)::int as refunded
     from payments p where p.id = $1 for update`,
    [input.paymentId],
  );
  const row = payment.rows[0];
  if (!row) return null;
  const amount = Math.min(Math.max(0, Math.round(input.amount)), row.amount - row.refunded);
  if (amount <= 0) return null;

  const inserted = await client.query<{ id: string }>(
    `insert into refunds (payment_id, booking_id, amount, kind, reason, incident_id)
     values ($1, $2, $3, $4, $5, $6)
     on conflict do nothing
     returning id`,
    [input.paymentId, input.bookingId, amount, input.kind, input.reason, input.incidentId ?? null],
  );
  return inserted.rows[0]?.id ?? null;
}

/**
 * Compensation (UC-09, UC-12) is paid next to the refund of the price, so it is not capped
 * by what the payment has left. It is sent through the same gateway path; a gateway that
 * refuses more than the captured amount leaves it FAILED for the admin to pay by hand.
 */
export async function recordCompensation(
  client: Pick<PoolClient, "query">,
  input: { paymentId: string; bookingId: string; amount: number; reason: string; incidentId: string },
) {
  const amount = Math.max(0, Math.round(input.amount));
  if (amount <= 0) return null;
  const inserted = await client.query<{ id: string }>(
    `insert into refunds (payment_id, booking_id, amount, kind, reason, incident_id)
     values ($1, $2, $3, 'compensation', $4, $5) returning id`,
    [input.paymentId, input.bookingId, amount, input.reason, input.incidentId],
  );
  return inserted.rows[0]?.id ?? null;
}

/** The successful payment that confirmed a booking, if any. */
export async function appliedPaymentFor(client: Pick<PoolClient, "query">, bookingId: string) {
  const rows = await client.query<{ id: string }>(
    `select id from payments
     where booking_id = $1 and status = 'SUCCESS' and settlement = 'applied'
     order by paid_at desc limit 1`,
    [bookingId],
  );
  return rows.rows[0]?.id ?? null;
}
