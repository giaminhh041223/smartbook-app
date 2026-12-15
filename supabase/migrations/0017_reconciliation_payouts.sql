-- Report alignment, phase 5 (sections 4.2.1.9, 4.2.1.11, 4.3.2.9, 4.3.2.10; UC-13, UC-14):
--   * reconciliation of payments and refunds with the gateway's records for a payout cycle;
--   * payout batches and lines for properties (10% commission) and transport partners
--     (15% commission, penalties deducted);
--   * a simulated bank-side ledger for the mock gateway, so reconciliation can be exercised
--     without VNPay (the VNPay sandbox has no list endpoint; its adapter asks per payment).
-- Extra tables compared with the report: payout_batches, reconciliation_items, mock_gateway_ledger.
-- payout.hotel_id is the report's property_id (the prototype keeps the table name hotels).

alter table payments add column if not exists reconciled_at timestamptz;
alter table refunds add column if not exists reconciled boolean not null default false;
alter table refunds add column if not exists reconciled_at timestamptz;

create table if not exists mock_gateway_ledger (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('PAYMENT', 'REFUND')),
  -- PAYMENT: the merchant transaction reference; REFUND: the refund request id.
  ref text not null,
  txn_ref text not null,
  provider_txn_id text,
  amount integer not null check (amount >= 0),
  status text not null check (status in ('SUCCESS', 'FAILED')),
  created_at timestamptz not null default now()
);
create unique index if not exists mock_gateway_ledger_ref_idx on mock_gateway_ledger(kind, ref) where status = 'SUCCESS';
create index if not exists mock_gateway_ledger_created_idx on mock_gateway_ledger(created_at);

create table if not exists payout_batches (
  id uuid primary key default gen_random_uuid(),
  -- Accounting period, for example 2026-12-W1 (days 1-7 of December 2026).
  cycle text not null check (cycle ~ '^\d{4}-\d{2}-W[1-5]$'),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'NEEDS_REVIEW', 'APPROVED', 'PAID')),
  summary jsonb not null default '{}'::jsonb,
  created_by uuid references users(id) on delete set null,
  approved_by uuid references users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
-- Only one unapproved batch per cycle; running reconciliation again replaces it.
create unique index if not exists payout_batches_open_cycle_idx
  on payout_batches(cycle) where status in ('DRAFT', 'NEEDS_REVIEW');
create index if not exists payout_batches_cycle_idx on payout_batches(cycle, created_at);

create table if not exists payouts (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references payout_batches(id) on delete cascade,
  cycle text not null,
  payee_type text not null check (payee_type in ('PROPERTY', 'PARTNER')),
  hotel_id uuid references hotels(id) on delete restrict,
  partner_id uuid references partners(id) on delete restrict,
  gross_amount integer not null check (gross_amount >= 0),
  commission integer not null check (commission >= 0),
  penalty integer not null default 0 check (penalty >= 0),
  net_amount integer not null,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'NEEDS_REVIEW', 'APPROVED', 'PAID')),
  transfer_ref text,
  created_at timestamptz not null default now(),
  constraint payouts_payee_check check (
    (payee_type = 'PROPERTY' and hotel_id is not null and partner_id is null)
    or (payee_type = 'PARTNER' and partner_id is not null and hotel_id is null)
  ),
  constraint payouts_net_check check (net_amount = gross_amount - commission - penalty and net_amount >= 0)
);
create index if not exists payouts_batch_idx on payouts(batch_id);
create index if not exists payouts_hotel_idx on payouts(hotel_id) where hotel_id is not null;
create index if not exists payouts_partner_idx on payouts(partner_id) where partner_id is not null;

-- What a payout line covers; releasing a draft (ON DELETE SET NULL) frees these again.
alter table booking_items add column if not exists payout_id uuid references payouts(id) on delete set null;
alter table incidents add column if not exists payout_id uuid references payouts(id) on delete set null;
create index if not exists booking_items_payout_idx on booking_items(payout_id) where payout_id is not null;
create index if not exists incidents_payout_idx on incidents(payout_id) where payout_id is not null;

create table if not exists reconciliation_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references payout_batches(id) on delete cascade,
  kind text not null check (kind in ('PAYMENT', 'REFUND')),
  ref text not null,
  payment_id uuid references payments(id) on delete set null,
  refund_id uuid references refunds(id) on delete set null,
  booking_id uuid references bookings(id) on delete set null,
  local_amount integer,
  gateway_amount integer,
  result text not null check (result in ('MATCHED', 'AMOUNT_MISMATCH', 'STATUS_MISMATCH', 'MISSING_AT_GATEWAY', 'MISSING_LOCALLY')),
  resolved boolean not null default false,
  note text,
  resolved_by uuid references users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists reconciliation_items_batch_idx on reconciliation_items(batch_id, result);

alter table mock_gateway_ledger enable row level security;
alter table payout_batches enable row level security;
alter table payouts enable row level security;
alter table reconciliation_items enable row level security;
revoke all on table mock_gateway_ledger, payout_batches, payouts, reconciliation_items from anon, authenticated;
