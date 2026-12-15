-- SmartBook: delivery of notifications (UC-07 5, UC-14 6, BR-08 and reminders).
-- notification_outbox already queued messages; now a worker sends them: e-mail through SMTP and
-- SMS through a simulated provider. Reminders are queued once per booking or trip through
-- dedupe_key.

alter table notification_outbox drop constraint if exists notification_outbox_channel_check;
alter table notification_outbox add constraint notification_outbox_channel_check
  check (channel in ('email', 'sms'));

alter table notification_outbox add column if not exists subject text;
alter table notification_outbox add column if not exists body text;
alter table notification_outbox add column if not exists provider_ref text;
alter table notification_outbox add column if not exists last_error text;
alter table notification_outbox add column if not exists dedupe_key text;

create unique index if not exists notification_outbox_dedupe_idx
  on notification_outbox(dedupe_key) where dedupe_key is not null;
