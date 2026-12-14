create table if not exists admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_log_created_idx on admin_audit_log(created_at desc);
alter table admin_audit_log enable row level security;
revoke all on table admin_audit_log from anon, authenticated;
