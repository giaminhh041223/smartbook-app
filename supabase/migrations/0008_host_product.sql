-- Host listings are persisted in full and linked to a draft hotel + room types.
alter table host_properties add column if not exists description text;
alter table host_properties add column if not exists images jsonb not null default '[]'::jsonb;
alter table host_properties add column if not exists amenities jsonb not null default '[]'::jsonb;
alter table host_properties add column if not exists policies jsonb not null default '{}'::jsonb;
alter table host_properties add column if not exists destination_id uuid references destinations(id) on delete set null;
alter table host_properties add column if not exists slug text;
alter table host_properties add column if not exists rejection_reason text;
alter table host_properties add column if not exists approved_at timestamptz;
alter table host_properties add column if not exists approved_by uuid references users(id) on delete set null;

create unique index if not exists host_properties_slug_idx on host_properties(slug) where slug is not null;
create index if not exists host_properties_hotel_idx on host_properties(hotel_id);

alter table host_properties drop constraint if exists host_properties_status_check;
alter table host_properties
  add constraint host_properties_status_check
  check (status in ('draft', 'in_review', 'live', 'paused', 'rejected'));

alter table host_rooms add column if not exists room_type_id uuid references room_types(id) on delete set null;
alter table host_rooms add column if not exists max_guests smallint not null default 2 check (max_guests between 1 and 20);
alter table host_rooms add column if not exists size_m2 smallint not null default 25 check (size_m2 > 0);
alter table host_rooms add column if not exists bed text not null default '1 giường đôi';
alter table host_rooms add column if not exists view text;
alter table host_rooms add column if not exists refundable boolean not null default true;
alter table host_rooms add column if not exists breakfast boolean not null default false;
alter table host_rooms add column if not exists pay_at_property boolean not null default true;
alter table host_rooms add column if not exists sort_order smallint not null default 0;

create index if not exists host_rooms_room_type_idx on host_rooms(room_type_id);
