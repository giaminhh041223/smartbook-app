-- SmartBook cloud schema (PostgreSQL / Supabase / Neon)
-- Demo schema for an original booking platform. No third-party content is included.

create table if not exists destinations (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  region text not null,
  country text not null default 'Vietnam',
  lat double precision not null,
  lng double precision not null,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists amenities (
  id integer primary key,
  name text unique not null,
  category text not null,
  icon text
);

create table if not exists hotels (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  destination_id uuid not null references destinations(id) on delete restrict,
  type text not null check (type in ('hotel', 'resort', 'apartment', 'villa', 'homestay', 'hostel')),
  stars smallint not null check (stars between 1 and 5),
  rating numeric(3,1) not null check (rating between 0 and 10),
  review_count integer not null default 0 check (review_count >= 0),
  price_from integer not null check (price_from > 0),
  original_price_from integer not null check (original_price_from >= price_from),
  currency char(3) not null default 'VND',
  address text not null,
  lat double precision not null,
  lng double precision not null,
  distance_to_center_km numeric(4,1) not null default 0,
  beachfront boolean not null default false,
  free_cancellation boolean not null default true,
  breakfast_included boolean not null default false,
  description text not null,
  highlights jsonb not null default '[]'::jsonb,
  source text not null default 'synthetic' check (source in ('synthetic', 'osm')),
  osm_type text,
  osm_id bigint,
  source_url text,
  attribution text,
  status text not null default 'live' check (status in ('live', 'draft', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists hotel_images (
  id uuid primary key default gen_random_uuid(),
  hotel_id uuid not null references hotels(id) on delete cascade,
  url text not null,
  alt text not null,
  sort_order smallint not null default 0,
  source_url text,
  author text,
  license text,
  license_url text,
  is_illustrative boolean not null default false,
  unique (hotel_id, sort_order)
);

create table if not exists hotel_amenities (
  hotel_id uuid not null references hotels(id) on delete cascade,
  amenity_id integer not null references amenities(id) on delete restrict,
  primary key (hotel_id, amenity_id)
);

create table if not exists room_types (
  id uuid primary key default gen_random_uuid(),
  hotel_id uuid not null references hotels(id) on delete cascade,
  name text not null,
  size_m2 integer not null check (size_m2 > 0),
  bed text not null,
  max_guests smallint not null check (max_guests between 1 and 8),
  view text,
  price integer not null check (price > 0),
  original_price integer not null check (original_price >= price),
  tax_rate numeric(4,2) not null default 0.13,
  refundable boolean not null default true,
  breakfast boolean not null default false,
  pay_at_property boolean not null default true,
  rooms_left smallint not null default 5 check (rooms_left >= 0),
  perks jsonb not null default '[]'::jsonb,
  sort_order smallint not null default 0
);

create table if not exists rate_plans (
  id uuid primary key default gen_random_uuid(),
  room_type_id uuid not null references room_types(id) on delete cascade,
  name text not null,
  price integer not null check (price > 0),
  refundable boolean not null default true,
  breakfast boolean not null default false,
  pay_at_property boolean not null default true,
  cancellation_deadline text,
  is_default boolean not null default false
);

create table if not exists reviews (
  id uuid primary key default gen_random_uuid(),
  hotel_id uuid not null references hotels(id) on delete cascade,
  author text not null,
  country text not null,
  score numeric(3,1) not null check (score between 0 and 10),
  title text not null,
  body text not null,
  stay_date date not null,
  created_at timestamptz not null default now()
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  full_name text not null,
  role text not null default 'customer' check (role in ('customer', 'host', 'admin')),
  phone text,
  created_at timestamptz not null default now()
);

create table if not exists bookings (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  user_id uuid references users(id) on delete set null,
  hotel_id uuid not null references hotels(id) on delete restrict,
  room_type_id uuid not null references room_types(id) on delete restrict,
  check_in date not null,
  check_out date not null,
  nights smallint not null check (nights > 0),
  guests smallint not null check (guests > 0),
  rooms smallint not null check (rooms > 0),
  room_total integer not null check (room_total >= 0),
  tax_total integer not null check (tax_total >= 0),
  total integer not null check (total >= 0),
  status text not null default 'confirmed' check (status in ('pending', 'confirmed', 'cancelled', 'completed')),
  guest_name text not null,
  guest_email text not null,
  guest_phone text,
  source text not null default 'web',
  created_at timestamptz not null default now()
);

create table if not exists host_properties (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references users(id) on delete cascade,
  hotel_id uuid references hotels(id) on delete set null,
  name text not null,
  type text not null check (type in ('hotel', 'resort', 'apartment', 'villa', 'homestay', 'hostel')),
  status text not null default 'draft' check (status in ('draft', 'in_review', 'live', 'paused')),
  address text not null,
  city text not null,
  completion smallint not null default 0 check (completion between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists host_rooms (
  id uuid primary key default gen_random_uuid(),
  host_property_id uuid not null references host_properties(id) on delete cascade,
  name text not null,
  price integer not null check (price > 0),
  inventory smallint not null default 1 check (inventory >= 0),
  created_at timestamptz not null default now()
);

create table if not exists calendar_days (
  id bigint generated always as identity primary key,
  room_type_id uuid not null references room_types(id) on delete cascade,
  date date not null,
  available boolean not null default true,
  price integer check (price > 0),
  min_nights smallint not null default 1,
  unique (room_type_id, date)
);

create table if not exists promotions (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  discount_percent smallint not null check (discount_percent between 1 and 80),
  start_date date not null,
  end_date date not null,
  active boolean not null default true,
  description text
);

create table if not exists genius_tiers (
  level smallint primary key check (level between 1 and 3),
  name text not null,
  stay_discount smallint not null,
  car_discount smallint not null,
  perks jsonb not null default '[]'::jsonb
);

create index if not exists hotels_destination_idx on hotels(destination_id);
create index if not exists hotels_rating_idx on hotels(rating desc);
create index if not exists hotels_price_idx on hotels(price_from);
create index if not exists hotels_source_idx on hotels(source);
create index if not exists room_types_hotel_idx on room_types(hotel_id);
create index if not exists reviews_hotel_idx on reviews(hotel_id);
create index if not exists bookings_hotel_idx on bookings(hotel_id);
create index if not exists bookings_status_idx on bookings(status);
create index if not exists bookings_created_idx on bookings(created_at desc);
create index if not exists host_properties_host_idx on host_properties(host_id);
create index if not exists calendar_days_date_idx on calendar_days(date);

create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists hotels_set_updated_at on hotels;
create trigger hotels_set_updated_at
before update on hotels
for each row execute function set_updated_at();

drop trigger if exists host_properties_set_updated_at on host_properties;
create trigger host_properties_set_updated_at
before update on host_properties
for each row execute function set_updated_at();

-- Supabase Row Level Security (demo policies; tighten before production).
alter table destinations enable row level security;
alter table amenities enable row level security;
alter table hotels enable row level security;
alter table hotel_images enable row level security;
alter table hotel_amenities enable row level security;
alter table room_types enable row level security;
alter table rate_plans enable row level security;
alter table reviews enable row level security;
alter table promotions enable row level security;
alter table genius_tiers enable row level security;
alter table users enable row level security;
alter table bookings enable row level security;
alter table host_properties enable row level security;
alter table host_rooms enable row level security;
alter table calendar_days enable row level security;

drop policy if exists "public read destinations" on destinations;
create policy "public read destinations" on destinations for select using (true);
drop policy if exists "public read amenities" on amenities;
create policy "public read amenities" on amenities for select using (true);
drop policy if exists "public read hotels" on hotels;
create policy "public read hotels" on hotels for select using (true);
drop policy if exists "public read hotel_images" on hotel_images;
create policy "public read hotel_images" on hotel_images for select using (true);
drop policy if exists "public read hotel_amenities" on hotel_amenities;
create policy "public read hotel_amenities" on hotel_amenities for select using (true);
drop policy if exists "public read room_types" on room_types;
create policy "public read room_types" on room_types for select using (true);
drop policy if exists "public read rate_plans" on rate_plans;
create policy "public read rate_plans" on rate_plans for select using (true);
drop policy if exists "public read reviews" on reviews;
create policy "public read reviews" on reviews for select using (true);
drop policy if exists "public read promotions" on promotions;
create policy "public read promotions" on promotions for select using (true);
drop policy if exists "public read genius_tiers" on genius_tiers;
create policy "public read genius_tiers" on genius_tiers for select using (true);

-- Demo-only booking policies. Replace with auth.uid()-scoped policies in production.
drop policy if exists "demo booking insert" on bookings;
create policy "demo booking insert" on bookings for insert with check (true);
drop policy if exists "demo booking read" on bookings;
create policy "demo booking read" on bookings for select using (true);
drop policy if exists "demo host property read" on host_properties;
create policy "demo host property read" on host_properties for select using (true);
drop policy if exists "demo host room read" on host_rooms;
create policy "demo host room read" on host_rooms for select using (true);
drop policy if exists "demo calendar read" on calendar_days;
create policy "demo calendar read" on calendar_days for select using (true);
