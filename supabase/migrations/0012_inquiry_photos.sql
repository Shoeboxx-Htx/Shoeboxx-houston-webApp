-- ============================================================================
-- Seller photos on Sell/Trade offers.
--   * inquiries.photos — storage paths (max 6) in the PRIVATE inquiry-photos
--     bucket. Sellers' photos can show their home, receipts, etc., so they are
--     never public: admins view them through short-lived signed URLs.
--   * rate_limit_events — generic server-side throttle log (service_role
--     only), used to cap anonymous photo uploads per visitor.
-- Idempotent: safe to run more than once.
-- ============================================================================

alter table inquiries
  add column if not exists photos text[] not null default '{}';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'inquiries_photos_max') then
    alter table inquiries
      add constraint inquiries_photos_max
      check (coalesce(array_length(photos, 1), 0) <= 6);
  end if;
end $$;

-- ---- Throttle log (server-only) --------------------------------------------
create table if not exists rate_limit_events (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind       text not null,          -- e.g. 'inquiry_photo'
  key        text not null           -- e.g. a hashed visitor IP
);
create index if not exists rate_limit_events_lookup_idx
  on rate_limit_events (kind, key, created_at desc);

alter table rate_limit_events enable row level security;
revoke all on table rate_limit_events from anon, authenticated;
grant select, insert, delete on table rate_limit_events to service_role;

-- ---- Private bucket for seller photos --------------------------------------
-- Uploads use one-time signed URLs issued by the server; reads use signed
-- URLs generated for staff. No storage policies needed (and none granted).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('inquiry-photos', 'inquiry-photos', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
