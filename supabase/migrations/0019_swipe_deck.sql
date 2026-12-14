-- ============================================================================
-- Swipe deck (Site v2 plan, "Swipe deck").
--
--   * swipes — one row per card swiped: who (customer or anonymous browser),
--     which style/size/condition, the price shown, the action (pass | like |
--     hunt), how long they looked (dwell_ms) and why the card was in the deck.
--     Written by the server only; staff with manage_customers read it.
--   * products.comeback_price_new / comeback_price_used — what the shop would
--     list the style at if it came back. Swipe cards for sold styles show this
--     (never the price it sold for). Optional: without them the card price is
--     derived from retail (see src/lib/swipe/pricing.ts).
-- Idempotent.
-- ============================================================================

alter table products
  add column if not exists comeback_price_new  numeric(10,2) check (comeback_price_new is null or comeback_price_new > 0),
  add column if not exists comeback_price_used numeric(10,2) check (comeback_price_used is null or comeback_price_used > 0);

-- Expose them publicly (they're asking prices for a hypothetical pair, shown
-- on swipe cards), appended so existing columns keep their order.
create or replace view products_public as
  select id, created_at, brand, model, colorway, category, style_code,
         retail_price, description, tags, slug, hero_images, status, featured,
         comeback_price_new, comeback_price_used
  from products
  where status in ('live', 'archived');
revoke all on table products_public from anon, authenticated;
grant select on table products_public to anon, authenticated, service_role;

create table if not exists swipes (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  customer_id  uuid references customers (id) on delete cascade,
  anon_id      uuid,
  product_id   uuid not null references products (id) on delete cascade,
  unit_id      uuid references units (id) on delete set null,
  size         text,
  condition    text not null check (condition in ('new', 'used')),
  shown_price  numeric(10,2),
  action       text not null check (action in ('pass', 'like', 'hunt')),
  dwell_ms     int check (dwell_ms is null or dwell_ms between 0 and 600000),
  deck_source  text not null check (deck_source in ('in_stock', 'comeback', 'discovery', 'condition_pair')),
  constraint swipes_who check (customer_id is not null or anon_id is not null)
);
create index if not exists swipes_customer_idx on swipes (customer_id, created_at desc);
create index if not exists swipes_anon_idx on swipes (anon_id, created_at desc) where customer_id is null;
create index if not exists swipes_product_idx on swipes (product_id, created_at desc);
create index if not exists swipes_recent_idx on swipes (created_at desc);

alter table swipes enable row level security;
drop policy if exists swipes_staff_read on swipes;
create policy swipes_staff_read on swipes
  for select to authenticated using (has_perm('manage_customers'));
revoke all on table swipes from anon, authenticated;
grant select on table swipes to authenticated;
grant select, insert, update, delete on table swipes to service_role;

-- Identifying also claims the browser's earlier swipes.
create or replace function link_anon_to_customer(p_anon_id uuid, p_customer_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_anon_id is null or p_customer_id is null then return; end if;
  insert into customer_anon_links (anon_id, customer_id)
  values (p_anon_id, p_customer_id)
  on conflict (anon_id) do update set customer_id = excluded.customer_id, linked_at = now();

  update customer_events set customer_id = p_customer_id
   where anon_id = p_anon_id and customer_id is null;
  update swipes set customer_id = p_customer_id
   where anon_id = p_anon_id and customer_id is null;
end;
$$;
revoke all on function link_anon_to_customer(uuid, uuid) from public, anon, authenticated;
grant execute on function link_anon_to_customer(uuid, uuid) to service_role;
