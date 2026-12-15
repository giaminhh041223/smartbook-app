-- Report alignment, phase 3: car transfers (sections 4.2.1.9 to 4.2.1.12, 4.3.2.11 to 4.3.2.15):
--   * a PARTNER role and the partner, route_fare, vehicle, driver and trip tables;
--   * ride items in booking_items (columns exist since 0013) priced from route_fare;
--   * a database rule that no vehicle or driver has two overlapping ASSIGNED trips (NFR-02).
-- Extra columns compared with the report: route_fare.destination_id / direction / active
-- (find the fares of a property's area), booking_item.landing_time, booking.ride_total,
-- trip.assigned_at / duration_minutes / decline_reason.

alter table users drop constraint if exists users_role_check;
alter table users add constraint users_role_check
  check (role in ('customer', 'host', 'admin', 'partner'));

create table if not exists partners (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 1),
  licence_no text unique,
  contract_no text unique,
  sla_response_minutes integer not null default 30 check (sla_response_minutes > 0),
  status text not null default 'INACTIVE' check (status in ('ACTIVE', 'INACTIVE', 'TERMINATED')),
  violation_count integer not null default 0 check (violation_count >= 0),
  created_at timestamptz not null default now(),
  -- A partner without a licence and a contract is never activated (UC-11 alternative 1a).
  constraint partners_active_needs_contract
    check (status <> 'ACTIVE' or (licence_no is not null and contract_no is not null))
);

alter table users add column if not exists partner_id uuid references partners(id) on delete set null;
create index if not exists users_partner_idx on users(partner_id) where partner_id is not null;

create table if not exists route_fares (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partners(id) on delete cascade,
  destination_id uuid references destinations(id) on delete cascade,
  direction text not null check (direction in ('to_property', 'from_property')),
  origin text not null check (length(trim(origin)) > 0),
  destination text not null check (length(trim(destination)) > 0),
  vehicle_type text not null check (length(trim(vehicle_type)) > 0),
  capacity integer not null check (capacity > 0),
  luggage_limit integer not null check (luggage_limit >= 0),
  fixed_price integer not null check (fixed_price > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (partner_id, origin, destination, vehicle_type)
);
create index if not exists route_fares_area_idx on route_fares(destination_id, direction) where active;

create table if not exists vehicles (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partners(id) on delete cascade,
  plate_number text not null unique check (length(trim(plate_number)) > 0),
  vehicle_type text not null check (length(trim(vehicle_type)) > 0),
  capacity integer not null check (capacity > 0),
  created_at timestamptz not null default now()
);
create index if not exists vehicles_partner_idx on vehicles(partner_id);

create table if not exists drivers (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partners(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  phone text not null check (length(trim(phone)) > 0),
  created_at timestamptz not null default now()
);
create index if not exists drivers_partner_idx on drivers(partner_id);

alter table bookings drop constraint if exists bookings_nights_check;
alter table bookings drop constraint if exists bookings_rooms_check;
-- A booking with only ride items has no nights and no rooms.
alter table bookings add constraint bookings_nights_check check (nights >= 0);
alter table bookings add constraint bookings_rooms_check check (rooms >= 0);
alter table bookings add column if not exists ride_total integer not null default 0 check (ride_total >= 0);

alter table booking_items add column if not exists landing_time timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'booking_items_route_fare_fk') then
    alter table booking_items
      add constraint booking_items_route_fare_fk
      foreign key (route_fare_id) references route_fares(id) on delete restrict;
  end if;
end $$;

create table if not exists trips (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null unique references booking_items(id) on delete cascade,
  partner_id uuid not null references partners(id) on delete restrict,
  vehicle_id uuid references vehicles(id) on delete restrict,
  driver_id uuid references drivers(id) on delete restrict,
  pickup_time timestamptz not null,
  landing_time timestamptz,
  arrived_at timestamptz,
  assigned_at timestamptz,
  response_deadline timestamptz not null,
  duration_minutes integer not null default 120 check (duration_minutes > 0),
  status text not null default 'REQUESTED'
    check (status in ('REQUESTED', 'ASSIGNED', 'DECLINED', 'NO_RESPONSE', 'UNASSIGNED', 'COMPLETED', 'CANCELLED')),
  decline_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trips_assigned_has_crew
    check (status <> 'ASSIGNED' or (vehicle_id is not null and driver_id is not null))
);
create index if not exists trips_partner_status_idx on trips(partner_id, status, pickup_time);
create index if not exists trips_deadline_idx on trips(response_deadline) where status = 'REQUESTED';

-- NFR-02: a vehicle or a driver never has two overlapping ASSIGNED trips. The advisory
-- lock serialises two assignments of the same vehicle or driver, so the check below sees
-- the other transaction's committed row.
create or replace function trips_no_overlap() returns trigger
language plpgsql as $$
begin
  if new.status <> 'ASSIGNED' then
    return new;
  end if;
  if new.vehicle_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('vehicle:' || new.vehicle_id::text, 0));
    if exists (
      select 1 from trips t
      where t.vehicle_id = new.vehicle_id and t.status = 'ASSIGNED' and t.id <> new.id
        and t.pickup_time < new.pickup_time + make_interval(mins => new.duration_minutes)
        and new.pickup_time < t.pickup_time + make_interval(mins => t.duration_minutes)
    ) then
      raise exception 'vehicle_busy' using errcode = '23P01';
    end if;
  end if;
  if new.driver_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('driver:' || new.driver_id::text, 0));
    if exists (
      select 1 from trips t
      where t.driver_id = new.driver_id and t.status = 'ASSIGNED' and t.id <> new.id
        and t.pickup_time < new.pickup_time + make_interval(mins => new.duration_minutes)
        and new.pickup_time < t.pickup_time + make_interval(mins => t.duration_minutes)
    ) then
      raise exception 'driver_busy' using errcode = '23P01';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trips_no_overlap_trg on trips;
create trigger trips_no_overlap_trg
  before insert or update of vehicle_id, driver_id, pickup_time, status, duration_minutes on trips
  for each row execute function trips_no_overlap();

alter table partners enable row level security;
alter table route_fares enable row level security;
alter table vehicles enable row level security;
alter table drivers enable row level security;
alter table trips enable row level security;
revoke all on table partners, route_fares, vehicles, drivers, trips from anon, authenticated;

-- Demo data so the prototype works without a set-up step: one licensed operator with a
-- small fleet and fixed fares between the main airport or station and each destination.
insert into partners (id, name, licence_no, contract_no, sla_response_minutes, status)
values ('00000000-0000-4000-8000-0000000000a1', 'SmartBook Demo Transport',
        'DEMO-LICENCE-001', 'DEMO-CONTRACT-001', 30, 'ACTIVE')
on conflict (id) do nothing;

with hubs(destination_name, hub, factor) as (
  values
    ('Hà Nội', 'Sân bay Nội Bài', 1.4),
    ('Đà Nẵng', 'Sân bay quốc tế Đà Nẵng', 0.8),
    ('Hội An', 'Sân bay quốc tế Đà Nẵng', 1.2),
    ('TP. Hồ Chí Minh', 'Sân bay Tân Sơn Nhất', 0.9),
    ('Nha Trang', 'Sân bay Cam Ranh', 1.5),
    ('Phú Quốc', 'Sân bay quốc tế Phú Quốc', 0.8),
    ('Đà Lạt', 'Sân bay Liên Khương', 1.3),
    ('Huế', 'Sân bay Phú Bài', 0.9),
    ('Quy Nhơn', 'Sân bay Phù Cát', 1.2),
    ('Cần Thơ', 'Sân bay Cần Thơ', 0.8),
    ('Phan Thiết', 'Ga Phan Thiết', 0.8),
    ('Sa Pa', 'Ga Lào Cai', 1.6)
),
vehicle_classes(vehicle_type, capacity, luggage_limit, base_price) as (
  values ('Xe 4 chỗ', 3, 3, 250000), ('Xe 7 chỗ', 6, 5, 350000), ('Xe 16 chỗ', 14, 12, 650000)
),
directions(direction) as (values ('to_property'), ('from_property'))
insert into route_fares
  (partner_id, destination_id, direction, origin, destination, vehicle_type, capacity, luggage_limit, fixed_price)
select '00000000-0000-4000-8000-0000000000a1', d.id, dir.direction,
       case when dir.direction = 'to_property' then h.hub else 'Khu vực ' || d.name end,
       case when dir.direction = 'to_property' then 'Khu vực ' || d.name else h.hub end,
       v.vehicle_type, v.capacity, v.luggage_limit,
       (round(v.base_price * h.factor / 10000) * 10000)::int
from destinations d
join hubs h on h.destination_name = d.name
cross join vehicle_classes v
cross join directions dir
on conflict (partner_id, origin, destination, vehicle_type) do nothing;

insert into vehicles (partner_id, plate_number, vehicle_type, capacity) values
  ('00000000-0000-4000-8000-0000000000a1', '43A-100.01', 'Xe 4 chỗ', 4),
  ('00000000-0000-4000-8000-0000000000a1', '43A-100.02', 'Xe 4 chỗ', 4),
  ('00000000-0000-4000-8000-0000000000a1', '43A-200.01', 'Xe 7 chỗ', 7),
  ('00000000-0000-4000-8000-0000000000a1', '43B-300.01', 'Xe 16 chỗ', 16)
on conflict (plate_number) do nothing;

insert into drivers (partner_id, name, phone)
select '00000000-0000-4000-8000-0000000000a1', v.name, v.phone
from (values ('Trần Văn Hải', '0905000001'), ('Lê Quang Minh', '0905000002'), ('Phạm Thị Lan', '0905000003')) as v(name, phone)
where not exists (
  select 1 from drivers d where d.partner_id = '00000000-0000-4000-8000-0000000000a1' and d.phone = v.phone
);
