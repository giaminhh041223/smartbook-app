-- SmartBook: the last requirements of the report that the prototype lacked.
--   BR-10  guest details saved for the next booking, only with the guest's consent
--   BR-08  allotment: the rooms a property gives to SmartBook for a range of nights
--   BR-12  kiosk check-in with the booking code

-- One row per guest who agreed to keep their details. Withdrawing consent deletes the row.
create table if not exists guest_profiles (
  user_id uuid primary key references users(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  email text not null check (email ~ '^\S+@\S+\.\S+$'),
  phone text check (phone is null or length(phone) <= 30),
  consent_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A declared allotment is applied to calendar_days.inventory for each night of the range.
-- A cancelled allotment hands those nights back to the room's default stock.
create table if not exists room_allotments (
  id uuid primary key default gen_random_uuid(),
  room_type_id uuid not null references room_types(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  rooms smallint not null check (rooms >= 0),
  note text check (note is null or length(note) <= 200),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  constraint room_allotments_range check (end_date >= start_date and end_date - start_date <= 365)
);
create index if not exists room_allotments_room_idx on room_allotments(room_type_id, start_date)
  where cancelled_at is null;

alter table bookings add column if not exists checked_in_at timestamptz;
alter table bookings add column if not exists checked_in_via text
  check (checked_in_via is null or checked_in_via in ('KIOSK', 'DESK'));

alter table guest_profiles enable row level security;
alter table room_allotments enable row level security;
revoke all on table guest_profiles, room_allotments from anon, authenticated;
