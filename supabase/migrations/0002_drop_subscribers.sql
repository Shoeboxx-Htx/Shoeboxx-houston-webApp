-- Drop-alert subscribers (general newsletter for new-arrival alerts).
-- Distinct from waitlist_entries, which are product+size specific.

create table drop_subscribers (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email      text not null unique
);

alter table drop_subscribers enable row level security;

-- Public may subscribe (insert only); only admin can read the list.
create policy anon_insert_subscribers on drop_subscribers
  for insert to anon with check (true);
create policy admin_all_subscribers on drop_subscribers
  for all to authenticated using (true) with check (true);
