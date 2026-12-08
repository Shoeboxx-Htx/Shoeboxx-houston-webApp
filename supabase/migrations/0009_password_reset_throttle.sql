-- ============================================================================
-- Throttle for password-reset emails. The reset request form is public, so
-- without a limit anyone could flood an address (and the shop's Resend quota).
-- Written and read only by the server (service_role); RLS on with no policies
-- means anon/authenticated can't touch it.
-- ============================================================================

create table if not exists auth_email_throttle (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email      text not null,
  kind       text not null default 'password_reset'
);

create index if not exists auth_email_throttle_lookup_idx
  on auth_email_throttle (email, kind, created_at desc);

alter table auth_email_throttle enable row level security;

revoke all on table auth_email_throttle from anon, authenticated;
grant select, insert, delete on table auth_email_throttle to service_role;
