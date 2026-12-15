import "server-only";
import type { PoolClient } from "pg";
import { appliedPaymentFor, recordCompensation, recordRefund } from "../payments/refunds";

export type Tx = Pick<PoolClient, "query">;

/** Puts an item out of play and brings the booking's own state and refund total up to date. */
export async function closeItem(
  client: Tx,
  bookingId: string,
  itemId: string,
  outcome: { status: "CANCELLED" | "COMPLETED" | "MOVED"; refund: number },
) {
  await client.query(
    `update booking_items
     set status = $2, refund_total = refund_total + $3,
         cancelled_at = case when $2 = 'CANCELLED' then now() else cancelled_at end
     where id = $1`,
    [itemId, outcome.status, outcome.refund],
  );
  await settleBookingStatus(client, bookingId, outcome.refund);
}

/**
 * The booking follows its items: partially cancelled while some are open, completed when the
 * last open one was completed, cancelled when nothing is left.
 */
export async function settleBookingStatus(client: Tx, bookingId: string, addRefund = 0) {
  const counts = await client.query<{ open: number; completed: number; cancelled: number }>(
    `select count(*) filter (where status in ('PENDING', 'CONFIRMED'))::int as open,
            count(*) filter (where status = 'COMPLETED')::int as completed,
            count(*) filter (where status = 'CANCELLED')::int as cancelled
     from booking_items where booking_id = $1`,
    [bookingId],
  );
  const { open, completed, cancelled } = counts.rows[0];
  const current = await client.query<{ status: string }>("select status from bookings where id = $1", [bookingId]);
  let status = current.rows[0].status;
  if (open > 0) {
    if (status === "confirmed" && cancelled > 0) status = "partially_cancelled";
  } else if (completed > 0) {
    status = "completed";
  } else {
    status = "cancelled";
  }
  await client.query(
    `update bookings
     set status = $2, refund_total = refund_total + $3,
         cancelled_at = case when $2 = 'cancelled' then coalesce(cancelled_at, now()) else cancelled_at end,
         expires_at = case when $2 = 'cancelled' then null else expires_at end
     where id = $1`,
    [bookingId, status, addRefund],
  );
  return status;
}

/** Records the refund of the price and the compensation for an incident; returns the ids to send. */
export async function recordIncidentMoney(
  client: Tx,
  input: { incidentId: string; bookingId: string; refund: number; compensation: number; reason: string },
) {
  const paymentId = await appliedPaymentFor(client, input.bookingId);
  if (!paymentId) return [];
  const ids: string[] = [];
  const refund = await recordRefund(client, {
    paymentId,
    bookingId: input.bookingId,
    amount: input.refund,
    kind: "guarantee",
    reason: input.reason,
    incidentId: input.incidentId,
  });
  if (refund) ids.push(refund);
  const compensation = await recordCompensation(client, {
    paymentId,
    bookingId: input.bookingId,
    amount: input.compensation,
    reason: `Bồi thường: ${input.reason}`,
    incidentId: input.incidentId,
  });
  if (compensation) ids.push(compensation);
  return ids;
}

export async function notifyGuest(
  client: Tx,
  bookingId: string,
  template: string,
  payload: Record<string, unknown>,
) {
  await client.query(
    `insert into notification_outbox (booking_id, user_id, template, recipient, payload)
     select b.id, b.user_id, $2, b.guest_email, $3::jsonb || jsonb_build_object('code', b.code)
     from bookings b where b.id = $1 and b.guest_email is not null`,
    [bookingId, template, JSON.stringify(payload)],
  );
}

export async function notifyPartner(
  client: Tx,
  partnerId: string,
  bookingId: string,
  template: string,
  payload: Record<string, unknown>,
) {
  await client.query(
    `insert into notification_outbox (booking_id, user_id, template, recipient, payload)
     select $1, u.id, $3, u.email, $4::jsonb from users u where u.partner_id = $2`,
    [bookingId, partnerId, template, JSON.stringify(payload)],
  );
}

export async function notifyHost(
  client: Tx,
  hotelId: string,
  bookingId: string | null,
  template: string,
  payload: Record<string, unknown>,
) {
  await client.query(
    `insert into notification_outbox (booking_id, user_id, template, recipient, payload)
     select $2, u.id, $3, u.email, $4::jsonb
     from host_properties hp join users u on u.id = hp.host_id
     where hp.hotel_id = $1`,
    [hotelId, bookingId, template, JSON.stringify(payload)],
  );
}

export async function logEvent(client: Tx, bookingId: string | null, type: string, actorId: string | null, metadata: unknown) {
  if (!bookingId) return;
  await client.query(
    `insert into booking_events (booking_id, event_type, actor_id, metadata) values ($1, $2, $3, $4::jsonb)`,
    [bookingId, type, actorId, JSON.stringify(metadata)],
  );
}

export async function audit(client: Tx, actorId: string, action: string, entityId: string, metadata: unknown) {
  await client.query(
    `insert into admin_audit_log (actor_id, action, entity_type, entity_id, metadata)
     values ($1, $2, 'incident', $3, $4::jsonb)`,
    [actorId, action, entityId, JSON.stringify(metadata)],
  );
}
