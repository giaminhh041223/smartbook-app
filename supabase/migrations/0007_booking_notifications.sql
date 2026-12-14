alter table bookings add column if not exists refundable boolean not null default true;

create table if not exists notification_outbox (
  id bigint generated always as identity primary key,
  booking_id uuid references bookings(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  channel text not null default 'email' check (channel in ('email')),
  template text not null,
  recipient text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts smallint not null default 0,
  scheduled_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notification_outbox_pending_idx
  on notification_outbox(status, scheduled_at);

alter table notification_outbox enable row level security;
revoke all on table notification_outbox from anon, authenticated;
