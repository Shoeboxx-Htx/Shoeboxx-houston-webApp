-- Customer inquiries: sell/trade offers (Shoeboxx buys sneakers too) and
-- general contact messages. Public may submit; only admin can read/manage.

create type inquiry_type as enum ('sell', 'trade', 'contact');

create table inquiries (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  type          inquiry_type not null,
  name          text not null,
  email         text not null,
  phone         text,
  item          text,               -- what they're offering (sell/trade)
  asking_price  numeric(10,2),
  message       text,
  handled       boolean not null default false
);

create index inquiries_open_idx on inquiries (created_at desc) where not handled;

alter table inquiries enable row level security;

create policy anon_insert_inquiries on inquiries
  for insert to anon with check (true);
create policy admin_all_inquiries on inquiries
  for all to authenticated using (true) with check (true);
