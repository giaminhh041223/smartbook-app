alter table reviews add column if not exists hidden boolean not null default false;
alter table reviews add column if not exists moderated_by uuid references users(id) on delete set null;
alter table reviews add column if not exists moderated_at timestamptz;
alter table reviews add column if not exists moderation_reason text;

create index if not exists reviews_hidden_idx on reviews(hotel_id, hidden);

drop policy if exists "public read reviews" on reviews;
create policy "public read reviews" on reviews for select using (not hidden);
