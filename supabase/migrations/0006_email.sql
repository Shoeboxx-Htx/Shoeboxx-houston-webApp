-- ============================================================================
-- Email lists + campaigns (admin-only; sends via Resend).
-- ============================================================================

create table email_lists (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name       text not null
);

create table email_list_members (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  list_id    uuid not null references email_lists (id) on delete cascade,
  email      text not null,
  unique (list_id, email)
);
create index email_list_members_list_idx on email_list_members (list_id);

create table email_campaigns (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  subject         text not null,
  body            text not null,
  audience        text not null,          -- 'list:<uuid>' | 'subscribers' | 'customers'
  recipient_count int not null default 0,
  sent_count      int not null default 0,
  status          text not null default 'sent',
  sent_at         timestamptz
);

alter table email_lists         enable row level security;
alter table email_list_members  enable row level security;
alter table email_campaigns     enable row level security;

create policy staff_all_email_lists on email_lists
  for all to authenticated using (is_staff()) with check (is_staff());
create policy staff_all_email_members on email_list_members
  for all to authenticated using (is_staff()) with check (is_staff());
create policy staff_all_email_campaigns on email_campaigns
  for all to authenticated using (is_staff()) with check (is_staff());
