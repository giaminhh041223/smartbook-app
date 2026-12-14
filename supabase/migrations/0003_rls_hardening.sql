-- Remove the original demo policies. The Next.js server uses the Postgres role from
-- DATABASE_URL; browser clients must never read/write personal data directly.
drop policy if exists "demo booking insert" on bookings;
drop policy if exists "demo booking read" on bookings;
drop policy if exists "demo host property read" on host_properties;
drop policy if exists "demo host room read" on host_rooms;
drop policy if exists "demo calendar read" on calendar_days;

-- Defense in depth: remove browser-role grants on personal tables.
revoke all on table users from anon, authenticated;
revoke all on table bookings from anon, authenticated;
revoke all on table host_properties from anon, authenticated;
revoke all on table host_rooms from anon, authenticated;
revoke all on table calendar_days from anon, authenticated;
