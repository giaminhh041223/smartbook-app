-- Report alignment (sections 4.2.1.5, 4.2.1.7, 4.2.1.8, 4.3.2.6, 4.3.2.7):
--   * a booking owns one or more booking_items, each with its own state;
--   * the booking lifecycle uses the report's states;
--   * room-nights that are not yet paid are protected by a hold. Holds live in Redis
--     (see src/lib/holds), so only booking.expires_at is stored here.

-- Lifecycle states: PENDING_PAYMENT, CONFIRMED, PARTIALLY_CANCELLED, CANCELLED,
-- EXPIRED, UNFULFILLABLE, COMPLETED (stored in lower case like the other enums).
alter table bookings drop constraint if exists bookings_status_check;

-- Bookings created before holds existed were pay-at-property and already counted
-- against stock, so they become confirmed instead of waiting for a payment.
update bookings set status = 'confirmed' where status = 'pending';

alter table bookings add constraint bookings_status_check check (
  status in (
    'pending_payment', 'confirmed', 'partially_cancelled', 'cancelled',
    'expired', 'unfulfillable', 'completed'
  )
);

alter table bookings add column if not exists channel text not null default 'ONLINE'
  check (channel in ('ONLINE', 'WALK_IN', 'PHONE'));
alter table bookings add column if not exists locked_price integer check (locked_price >= 0);
alter table bookings add column if not exists expires_at timestamptz;
alter table bookings add column if not exists release_note text;

-- Rooms now come from the items; keep the column for old rows only.
alter table bookings alter column room_type_id drop not null;

create index if not exists bookings_pending_expiry_idx
  on bookings(expires_at)
  where status = 'pending_payment';

create table if not exists booking_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete cascade,
  item_type text not null default 'ROOM' check (item_type in ('ROOM', 'RIDE')),
  room_type_id uuid references room_types(id) on delete restrict,
  check_in date,
  check_out date,
  quantity smallint not null default 1 check (quantity > 0),
  passengers smallint check (passengers > 0),
  luggage smallint check (luggage >= 0),
  route_fare_id uuid,
  pickup_time timestamptz,
  unit_price integer not null check (unit_price >= 0),
  line_total integer not null default 0 check (line_total >= 0),
  tax_total integer not null default 0 check (tax_total >= 0),
  refundable boolean not null default true,
  refund_total integer not null default 0 check (refund_total >= 0),
  cancelled_at timestamptz,
  status text not null default 'PENDING'
    check (status in ('PENDING', 'CONFIRMED', 'CANCELLED', 'MOVED', 'COMPLETED')),
  created_at timestamptz not null default now(),
  constraint booking_items_shape check (
    (item_type = 'ROOM' and room_type_id is not null and check_in is not null and check_out > check_in)
    or (item_type = 'RIDE' and pickup_time is not null)
  )
);

create index if not exists booking_items_booking_idx on booking_items(booking_id);

-- Room-nights that count against stock once paid.
create index if not exists booking_items_room_nights_idx
  on booking_items(room_type_id, check_in, check_out)
  where item_type = 'ROOM' and status = 'CONFIRMED';

-- One ROOM item for every existing booking.
insert into booking_items (
  booking_id, item_type, room_type_id, check_in, check_out, quantity, passengers,
  unit_price, line_total, tax_total, refundable, refund_total, cancelled_at, status, created_at
)
select b.id, 'ROOM', b.room_type_id, b.check_in, b.check_out, b.rooms, b.guests,
       case when b.nights * b.rooms > 0 then round(b.room_total::numeric / (b.nights * b.rooms))::int else 0 end,
       b.room_total, b.tax_total, b.refundable, b.refund_total, b.cancelled_at,
       case b.status
         when 'cancelled' then 'CANCELLED'
         when 'completed' then 'COMPLETED'
         else 'CONFIRMED'
       end,
       b.created_at
from bookings b
where b.room_type_id is not null
  and not exists (select 1 from booking_items i where i.booking_id = b.id);

alter table booking_items enable row level security;
revoke all on table booking_items from anon, authenticated;
