-- Report alignment (sections 4.2.1.9, 4.2.1.10, 4.3.2.8, 4.3.2.9): online payments and refunds.
--   * one payment row per attempt, matched to the gateway by txn_ref;
--   * provider_txn_id is unique, so a repeated gateway callback is recognised (NFR-03);
--   * a refund belongs to a successful payment and is retried until it succeeds.

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete restrict,
  provider text not null check (provider in ('vnpay', 'mock')),
  txn_ref text not null unique,
  provider_txn_id text unique,
  amount integer not null check (amount > 0),
  status text not null default 'PENDING' check (status in ('PENDING', 'SUCCESS', 'FAILED')),
  reconciled boolean not null default false,
  session_expires_at timestamptz,
  paid_at timestamptz,
  failure_code text,
  -- What the successful payment ended up doing: 'applied' confirmed the booking,
  -- 'refunded' means the booking could not be kept and the money goes back. NULL while
  -- a successful payment is still being settled, which a recovery job picks up.
  settlement text check (settlement in ('applied', 'refunded')),
  created_at timestamptz not null default now()
);

create index if not exists payments_booking_idx on payments(booking_id, created_at);
create index if not exists payments_unreconciled_idx on payments(paid_at) where status = 'SUCCESS' and not reconciled;
create index if not exists payments_unsettled_idx on payments(paid_at) where status = 'SUCCESS' and settlement is null;

create table if not exists refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references payments(id) on delete restrict,
  booking_id uuid not null references bookings(id) on delete restrict,
  amount integer not null check (amount >= 0),
  kind text not null check (kind in ('cancellation', 'unfulfillable', 'guarantee')),
  reason text not null,
  status text not null default 'PENDING' check (status in ('PENDING', 'SUCCESS', 'FAILED', 'NOT_REQUIRED')),
  provider_ref text,
  attempts smallint not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists refunds_open_idx on refunds(status, created_at) where status in ('PENDING', 'FAILED');
create index if not exists refunds_payment_idx on refunds(payment_id);

-- A late successful payment is refunded in full exactly once, however often the
-- callback or the recovery job runs.
create unique index if not exists refunds_unfulfillable_once_idx
  on refunds(payment_id) where kind = 'unfulfillable';

alter table payments enable row level security;
alter table refunds enable row level security;
revoke all on table payments from anon, authenticated;
revoke all on table refunds from anon, authenticated;
