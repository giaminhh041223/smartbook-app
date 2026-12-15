import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { withTransaction } from "../db";
import { FinanceError, PARTNER_COMMISSION_RATE, PROPERTY_COMMISSION_RATE, commissionOf, type cycleRange } from "./policy";

type Tx = Pick<PoolClient, "query">;
type Range = ReturnType<typeof cycleRange>;

// UC-14 steps 4 to 6. A property is paid the value of the room stays that ended in or before
// the cycle, less 10%. A transport partner is paid the completed rides, less 15% and the
// penalties charged to it. Only items whose payment was reconciled count, nothing is paid
// twice, and cancelled or refunded value never reaches a payout.

export type DraftLine = {
  id: string;
  payeeType: "PROPERTY" | "PARTNER";
  payeeId: string;
  gross: number;
  commission: number;
  penalty: number;
  net: number;
};

const RECONCILED_PAYMENT = `exists (
  select 1 from payments p
  where p.booking_id = b.id and p.status = 'SUCCESS' and p.settlement = 'applied' and p.reconciled)`;

type Candidate = { itemId: string; payee: string; amount: number };
type Penalty = { id: string; payee: string; amount: number };

/** Builds the DRAFT payout lines of a batch and claims the items and penalties they cover. */
export async function draftPayouts(client: Tx, batchId: string, range: Range): Promise<DraftLine[]> {
  const rooms = await client.query<{ item_id: string; payee: string; amount: number }>(
    `select i.id as item_id, b.hotel_id as payee, (i.line_total + i.tax_total - i.refund_total)::int as amount
     from booking_items i join bookings b on b.id = i.booking_id
     where i.item_type = 'ROOM' and i.status in ('CONFIRMED', 'COMPLETED') and i.payout_id is null
       and b.channel = 'ONLINE' and i.check_out <= $1::date and ${RECONCILED_PAYMENT}
     order by i.check_out, i.id`,
    [range.to],
  );
  const rides = await client.query<{ item_id: string; payee: string; amount: number }>(
    `select i.id as item_id, t.partner_id as payee, (i.line_total + i.tax_total - i.refund_total)::int as amount
     from booking_items i
     join bookings b on b.id = i.booking_id
     join trips t on t.item_id = i.id
     where i.item_type = 'RIDE' and i.status = 'COMPLETED' and i.payout_id is null
       and (i.pickup_time at time zone 'Asia/Ho_Chi_Minh')::date <= $1::date and ${RECONCILED_PAYMENT}
     order by i.pickup_time, i.id`,
    [range.to],
  );
  const propertyPenalties = await client.query<{ id: string; payee: string; amount: number }>(
    `select id, hotel_id as payee, penalty as amount from incidents
     where kind = 'DOUBLE_BOOKED' and cost_bearer = 'PROPERTY' and penalty > 0 and payout_id is null
       and status in ('RESOLVED', 'CLOSED') order by created_at, id`,
  );
  const partnerPenalties = await client.query<{ id: string; payee: string; amount: number }>(
    `select n.id, t.partner_id as payee, n.penalty as amount
     from incidents n join trips t on t.id = n.trip_id
     where n.kind = 'TRANSPORT' and n.penalty > 0 and n.payout_id is null
       and n.status in ('RESOLVED', 'CLOSED') order by n.created_at, n.id`,
  );

  const group = <T extends { payee: string }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const row of rows) map.set(row.payee, [...(map.get(row.payee) ?? []), row]);
    return map;
  };
  const toCandidates = (rows: { item_id: string; payee: string; amount: number }[]): Candidate[] =>
    rows.filter((row) => row.amount > 0).map((row) => ({ itemId: row.item_id, payee: row.payee, amount: row.amount }));

  const lines: DraftLine[] = [];
  const build = async (
    payeeType: "PROPERTY" | "PARTNER",
    items: Candidate[],
    penalties: Penalty[],
    rate: number,
  ) => {
    const grouped = group(items);
    const penaltiesBy = group(penalties);
    for (const [payee, rows] of grouped) {
      const gross = rows.reduce((sum, row) => sum + row.amount, 0);
      const commission = commissionOf(gross, rate);
      // A penalty larger than what is left carries over to the next cycle instead of making the net negative.
      let room = gross - commission;
      const applied: Penalty[] = [];
      for (const penalty of penaltiesBy.get(payee) ?? []) {
        if (penalty.amount > room) break;
        applied.push(penalty);
        room -= penalty.amount;
      }
      const penalty = applied.reduce((sum, row) => sum + row.amount, 0);
      const net = gross - commission - penalty;
      const created = await client.query<{ id: string }>(
        `insert into payouts (batch_id, cycle, payee_type, hotel_id, partner_id, gross_amount, commission, penalty, net_amount)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [batchId, range.cycle, payeeType, payeeType === "PROPERTY" ? payee : null, payeeType === "PARTNER" ? payee : null,
          gross, commission, penalty, net],
      );
      const id = created.rows[0].id;
      await client.query("update booking_items set payout_id = $1 where id = any($2::uuid[])", [id, rows.map((row) => row.itemId)]);
      if (applied.length) await client.query("update incidents set payout_id = $1 where id = any($2::uuid[])", [id, applied.map((row) => row.id)]);
      lines.push({ id, payeeType, payeeId: payee, gross, commission, penalty, net });
    }
  };

  await build("PROPERTY", toCandidates(rooms.rows), propertyPenalties.rows, PROPERTY_COMMISSION_RATE);
  await build("PARTNER", toCandidates(rides.rows), partnerPenalties.rows, PARTNER_COMMISSION_RATE);
  return lines;
}

/** UC-14 5: the admin keeps the batch unapproved for later. */
export async function leaveForReview(input: { batchId: string; adminId: string }) {
  return withTransaction(async (client) => {
    const found = await client.query<{ status: string }>("select status from payout_batches where id = $1 for update", [input.batchId]);
    const batch = found.rows[0];
    if (!batch) throw new FinanceError("batch_not_found", 404);
    if (batch.status === "PAID") throw new FinanceError("batch_paid", 409);
    await client.query("update payout_batches set status = 'NEEDS_REVIEW' where id = $1", [input.batchId]);
    await client.query("update payouts set status = 'NEEDS_REVIEW' where batch_id = $1 and status = 'DRAFT'", [input.batchId]);
    return { id: input.batchId, status: "NEEDS_REVIEW" as const };
  });
}

type LineNow = { id: string; gross_amount: number; penalty: number; gross_now: number; penalty_now: number };

/**
 * UC-14 5 and 6: locks the batch, checks every line against the current state of its items,
 * and pays the whole batch by simulated transfer. A line whose items changed since the draft
 * (a late refund, for example) is flagged and nothing in the batch is paid. Approving a batch
 * that is already paid returns the stored result instead of paying again.
 */
export async function approveBatch(input: { batchId: string; adminId: string }) {
  return withTransaction(async (client) => {
    const found = await client.query<{ id: string; cycle: string; status: string }>(
      "select id, cycle, status from payout_batches where id = $1 for update",
      [input.batchId],
    );
    const batch = found.rows[0];
    if (!batch) throw new FinanceError("batch_not_found", 404);

    const stored = async () =>
      (await client.query<{ id: string; payee_type: string; net_amount: number; transfer_ref: string | null }>(
        "select id, payee_type, net_amount, transfer_ref from payouts where batch_id = $1 order by created_at, id",
        [batch.id],
      )).rows;

    if (batch.status === "PAID") {
      return { status: "PAID" as const, reused: true, lines: await stored(), flagged: [] as string[] };
    }

    const lines = await client.query<LineNow>(
      `select p.id, p.gross_amount, p.penalty,
              coalesce((
                select sum(i.line_total + i.tax_total - i.refund_total)
                from booking_items i join bookings b on b.id = i.booking_id
                where i.payout_id = p.id
                  and ((i.item_type = 'ROOM' and i.status in ('CONFIRMED', 'COMPLETED'))
                       or (i.item_type = 'RIDE' and i.status = 'COMPLETED'))
                  and ${RECONCILED_PAYMENT}
              ), 0)::int as gross_now,
              coalesce((select sum(n.penalty) from incidents n where n.payout_id = p.id), 0)::int as penalty_now
       from payouts p where p.batch_id = $1 for update of p`,
      [batch.id],
    );
    const changed = lines.rows.filter((line) => line.gross_now !== line.gross_amount || line.penalty_now !== line.penalty);
    if (changed.length) {
      await client.query("update payouts set status = 'NEEDS_REVIEW' where id = any($1::uuid[])", [changed.map((line) => line.id)]);
      await client.query("update payout_batches set status = 'NEEDS_REVIEW' where id = $1", [batch.id]);
      return { status: "NEEDS_REVIEW" as const, reused: false, lines: await stored(), flagged: changed.map((line) => line.id) };
    }
    if (!lines.rows.length) throw new FinanceError("nothing_to_pay", 409);

    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    await client.query("update payout_batches set status = 'APPROVED', approved_by = $2, approved_at = now() where id = $1", [batch.id, input.adminId]);
    for (const line of lines.rows) {
      // Simulated bank or e-wallet transfer: the reference stands in for the bank's receipt.
      const reference = `SIM-${stamp}-${randomUUID().slice(0, 8).toUpperCase()}`;
      await client.query("update payouts set status = 'PAID', transfer_ref = $2 where id = $1", [line.id, reference]);
    }
    await client.query("update payout_batches set status = 'PAID' where id = $1", [batch.id]);

    // Properties and partners are told what they were paid (UC-14 6).
    await client.query(
      `insert into notification_outbox (booking_id, user_id, template, recipient, payload)
       select null, u.id, 'payout_paid', u.email,
              jsonb_build_object('cycle', p.cycle, 'gross', p.gross_amount, 'commission', p.commission,
                                 'penalty', p.penalty, 'net', p.net_amount, 'transferRef', p.transfer_ref)
       from payouts p
       join users u on (p.partner_id is not null and u.partner_id = p.partner_id)
                    or (p.hotel_id is not null and u.id in (select hp.host_id from host_properties hp where hp.hotel_id = p.hotel_id))
       where p.batch_id = $1`,
      [batch.id],
    );
    await client.query(
      `insert into admin_audit_log (actor_id, action, entity_type, entity_id, metadata)
       values ($1, 'payout_batch_paid', 'payout_batch', $2, $3::jsonb)`,
      [input.adminId, batch.id, JSON.stringify({ cycle: batch.cycle, lines: lines.rows.length })],
    );
    return { status: "PAID" as const, reused: false, lines: await stored(), flagged: [] as string[] };
  });
}
