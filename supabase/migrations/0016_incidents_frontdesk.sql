-- Report alignment, phase 4 (sections 4.2.1.6, 4.2.1.17, 4.3.2.2, 4.3.2.5, 4.3.2.16):
--   * incidents: transport guarantee cases (UC-09) and double-booked rooms (UC-12);
--   * waitlist for walk-in guests blocked by a protected hold (UC-06);
--   * walk-in and phone bookings entered at the front desk, with no customer account;
--   * the number of double-bookings per property (hotels.double_booking_count).
-- Extra columns compared with the report: incident.item_id / hotel_id / due_at /
-- cost_amount / refund_amount / compensation / offered_room_type_id / details,
-- waitlist.quantity / offered_at / booking_id, booking.created_by.

alter table hotels add column if not exists double_booking_count integer not null default 0
  check (double_booking_count >= 0);

-- A walk-in guest at the front desk may have no email address and no account.
alter table bookings alter column guest_email drop not null;
alter table bookings add column if not exists created_by uuid references users(id) on delete set null;

-- Compensation is paid next to the refund of the price (UC-09 4.1, 4.3; UC-12 2a).
alter table refunds drop constraint if exists refunds_kind_check;
alter table refunds add constraint refunds_kind_check
  check (kind in ('cancellation', 'unfulfillable', 'guarantee', 'compensation'));

create table if not exists incidents (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('TRANSPORT', 'DOUBLE_BOOKED')),
  type text not null check (type in ('CAR_UNAVAILABLE', 'LATE_PICKUP', 'DRIVER_NO_SHOW', 'GUEST_NO_SHOW', 'DOUBLE_BOOKED')),
  booking_id uuid references bookings(id) on delete restrict,
  item_id uuid references booking_items(id) on delete restrict,
  trip_id uuid references trips(id) on delete restrict,
  hotel_id uuid references hotels(id) on delete restrict,
  -- NULL when the system raised it, for example when a partner did not answer in time.
  reported_by uuid references users(id) on delete set null,
  status text not null default 'OPEN' check (status in ('OPEN', 'VERIFIED', 'RESOLVED', 'CLOSED')),
  resolution text,
  penalty integer not null default 0 check (penalty >= 0),
  cost_bearer text check (cost_bearer in ('FUND', 'PROPERTY', 'PARTNER')),
  cost_amount integer not null default 0 check (cost_amount >= 0),
  refund_amount integer not null default 0 check (refund_amount >= 0),
  compensation integer not null default 0 check (compensation >= 0),
  offered_room_type_id uuid references room_types(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  -- Incidents are closed within 24 hours (BR-07).
  due_at timestamptz not null default now() + interval '24 hours',
  resolved_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint incidents_kind_type check (
    (kind = 'TRANSPORT' and type <> 'DOUBLE_BOOKED' and trip_id is not null)
    or (kind = 'DOUBLE_BOOKED' and type = 'DOUBLE_BOOKED' and booking_id is not null and item_id is not null)
  )
);

-- One open case per ride and per room, however many times it is reported.
create unique index if not exists incidents_one_open_per_trip_idx
  on incidents(trip_id) where trip_id is not null and status in ('OPEN', 'VERIFIED');
create unique index if not exists incidents_one_open_per_item_idx
  on incidents(item_id) where kind = 'DOUBLE_BOOKED' and status in ('OPEN', 'VERIFIED');
create index if not exists incidents_status_idx on incidents(status, due_at);
create index if not exists incidents_booking_idx on incidents(booking_id);

create table if not exists waitlist (
  id uuid primary key default gen_random_uuid(),
  room_type_id uuid not null references room_types(id) on delete cascade,
  check_in date not null,
  check_out date not null check (check_out > check_in),
  quantity smallint not null default 1 check (quantity between 1 and 5),
  guest_name text not null check (length(trim(guest_name)) > 0),
  guest_phone text not null check (length(trim(guest_phone)) > 0),
  position integer not null check (position > 0),
  status text not null default 'WAITING' check (status in ('WAITING', 'OFFERED', 'CLOSED')),
  offered_at timestamptz,
  booking_id uuid references bookings(id) on delete set null,
  created_by uuid references users(id) on delete set null,
  closed_reason text,
  created_at timestamptz not null default now(),
  unique (room_type_id, position)
);
create index if not exists waitlist_open_idx on waitlist(room_type_id, position) where status in ('WAITING', 'OFFERED');

-- A refund that comes from an incident points back to it, so payouts can see the case.
alter table refunds add column if not exists incident_id uuid references incidents(id) on delete set null;
create index if not exists refunds_incident_idx on refunds(incident_id) where incident_id is not null;

alter table incidents enable row level security;
alter table waitlist enable row level security;
revoke all on table incidents, waitlist from anon, authenticated;
