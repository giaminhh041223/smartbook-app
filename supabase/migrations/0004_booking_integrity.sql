-- Date-level inventory + concurrency-safe booking + cancellation/audit support.
alter table calendar_days add column if not exists inventory smallint check (inventory >= 0);

alter table bookings add column if not exists idempotency_key text;
alter table bookings add column if not exists cancelled_at timestamptz;
alter table bookings add column if not exists cancelled_by uuid references users(id) on delete set null;
alter table bookings add column if not exists cancellation_reason text;
alter table bookings add column if not exists refund_total integer not null default 0 check (refund_total >= 0);

create unique index if not exists bookings_idempotency_key_idx
  on bookings(idempotency_key)
  where idempotency_key is not null;

create index if not exists bookings_room_dates_idx
  on bookings(room_type_id, check_in, check_out)
  where status in ('pending', 'confirmed');

create table if not exists booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references bookings(id) on delete cascade,
  event_type text not null,
  actor_id uuid references users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists booking_events_booking_idx on booking_events(booking_id, created_at);

alter table booking_events enable row level security;
revoke all on table booking_events from anon, authenticated;
