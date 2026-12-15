import "server-only";
import { dbQuery } from "../db";
import { render } from "./templates";
import type { EmailTransport, SmsTransport } from "./transports";

// Sends what notification_outbox holds (NFR-03: a failed message is retried, never lost).
// A message is leased first (attempts goes up and its time moves on), so two workers never send
// the same one, and a worker that dies mid-send only delays the message.

export const MAX_ATTEMPTS = 5;
const LEASE_SECONDS = 120;
const BATCH = 50;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9][0-9\s.-]{7,14}$/;

type Row = {
  id: string;
  channel: "email" | "sms";
  template: string;
  recipient: string;
  payload: Record<string, unknown> | null;
  attempts: number;
};

export type DeliveryResult = { sent: number; failed: number; retried: number; skipped: number };

export async function deliverPending(input: {
  email: EmailTransport | null;
  sms: SmsTransport | null;
  now?: Date;
  limit?: number;
}): Promise<DeliveryResult> {
  const result: DeliveryResult = { sent: 0, failed: 0, retried: 0, skipped: 0 };
  const channels = [input.email ? "email" : null, input.sms ? "sms" : null].filter((item): item is string => Boolean(item));
  if (!channels.length) return result;
  const now = input.now ?? new Date();

  const rows = await dbQuery<Row>(
    `update notification_outbox n
        set attempts = n.attempts + 1, scheduled_at = $2::timestamptz + make_interval(secs => $4)
      where n.id in (
        select id from notification_outbox
         where status = 'pending' and scheduled_at <= $2::timestamptz and attempts < $3 and channel = any($1::text[])
         order by scheduled_at, id limit $5 for update skip locked)
      returning n.id, n.channel, n.template, n.recipient, n.payload, n.attempts`,
    [channels, now, MAX_ATTEMPTS, LEASE_SECONDS, input.limit ?? BATCH],
  );

  for (const row of rows) {
    const valid = row.channel === "email" ? EMAIL.test(row.recipient) : PHONE.test(row.recipient);
    if (!valid) {
      await dbQuery("update notification_outbox set status = 'skipped', last_error = 'invalid_recipient' where id = $1", [row.id]);
      result.skipped += 1;
      continue;
    }
    const message = render(row.template, row.payload ?? {});
    try {
      const body = row.channel === "email" ? message.text : message.sms;
      const sent = row.channel === "email"
        ? await input.email!.send({ to: row.recipient, subject: message.subject, text: message.text })
        : await input.sms!.send({ to: row.recipient, text: message.sms });
      await dbQuery(
        `update notification_outbox
            set status = 'sent', sent_at = $2::timestamptz, subject = $3, body = $4, provider_ref = $5, last_error = null
          where id = $1`,
        [row.id, now, message.subject, body, sent.ref],
      );
      result.sent += 1;
    } catch (error) {
      const detail = (error as { message?: unknown } | null)?.message;
      const reason = String(typeof detail === "string" ? detail : error).slice(0, 300);
      const exhausted = row.attempts >= MAX_ATTEMPTS;
      // Exponential back-off: 1, 2, 4, 8 minutes after the failed attempts.
      await dbQuery(
        `update notification_outbox
            set status = $2, last_error = $3, scheduled_at = $4::timestamptz + make_interval(secs => $5)
          where id = $1`,
        [row.id, exhausted ? "failed" : "pending", reason, now, 60 * 2 ** (row.attempts - 1)],
      );
      if (exhausted) result.failed += 1;
      else result.retried += 1;
    }
  }
  return result;
}
