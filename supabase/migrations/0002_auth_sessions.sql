-- First-party session auth. Personal tables stay server-only; Supabase Auth can replace
-- this session layer later without changing the business schema.
alter table users add column if not exists password_hash text;
alter table users add column if not exists updated_at timestamptz not null default now();

drop trigger if exists users_set_updated_at on users;
create trigger users_set_updated_at
before update on users
for each row execute function set_updated_at();

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  user_agent text,
  ip text
);

create index if not exists sessions_user_idx on sessions(user_id);
create index if not exists sessions_expires_idx on sessions(expires_at);

alter table sessions enable row level security;
revoke all on table sessions from anon, authenticated;

comment on table sessions is 'Server-side auth sessions. Token values are stored only as SHA-256 hashes.';
