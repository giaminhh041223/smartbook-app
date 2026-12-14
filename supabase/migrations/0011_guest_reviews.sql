alter table reviews add column if not exists user_id uuid references users(id) on delete set null;
alter table reviews add column if not exists booking_id uuid references bookings(id) on delete set null;

create unique index if not exists reviews_booking_unique_idx
  on reviews(booking_id)
  where booking_id is not null;

create index if not exists reviews_user_idx on reviews(user_id);
