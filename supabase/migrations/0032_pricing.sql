-- ============================================================================
-- Pricing intelligence (Site v2 plan, "Pricing intelligence and AI").
--
--   units.market_comp     — the owner's resale-market comp at listing time
--                           (StockX/GOAT have no public API; typed in by hand).
--   unit_price_changes    — every asking-price change (manual, markdown, AI),
--                           so markdowns can be tracked and price-drop story
--                           posts can show "was / now". Asking prices only;
--                           sold prices are never written here.
--   pricing_suggestions   — what the pricing tools suggested (listing price,
--                           markdown, trade-in offer, box-label read), the
--                           inputs used and whether staff applied it. Audit
--                           trail, and lets the shop compare suggestions with
--                           what actually sold.
--   markdown_reviews      — the weekly stale-inventory review.
--
-- These hold cost and margin, so staff need view_financials to read them.
-- Writes come from server actions (service_role) after the permission check.
-- Idempotent: safe to run more than once.
-- ============================================================================

alter table units add column if not exists market_comp numeric(10,2);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'units_market_comp_sane') then
    alter table units add constraint units_market_comp_sane check (market_comp is null or (market_comp >= 0 and market_comp <= 1000000));
  end if;
end $$;
-- Staff read it like the other non-private unit columns (0013 pattern).
grant select (market_comp) on table units to authenticated;

-- ---------------------------------------------------------------------------
-- Asking-price history
-- ---------------------------------------------------------------------------
create table if not exists unit_price_changes (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  unit_id     uuid not null references units (id) on delete cascade,
  old_price   numeric(10,2) not null,
  new_price   numeric(10,2) not null,
  changed_by  uuid,
  -- 'manual' unless the app says otherwise for this transaction.
  source      text not null default 'manual',
  constraint unit_price_changes_source_check check (source in ('manual', 'markdown', 'ai', 'import'))
);
create index if not exists unit_price_changes_unit_idx on unit_price_changes (unit_id, created_at desc);
create index if not exists unit_price_changes_recent_idx on unit_price_changes (created_at desc);

create or replace function log_unit_price_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_src text := coalesce(nullif(current_setting('shoeboxx.price_source', true), ''), 'manual');
begin
  if new.asking_price is distinct from old.asking_price then
    if v_src not in ('manual', 'markdown', 'ai', 'import') then v_src := 'manual'; end if;
    insert into unit_price_changes (unit_id, old_price, new_price, changed_by, source)
    values (new.id, old.asking_price, new.asking_price, auth.uid(), v_src);
  end if;
  return null;
end;
$$;
revoke all on function log_unit_price_change() from public, anon, authenticated;

drop trigger if exists units_log_price_change on units;
create trigger units_log_price_change
  after update of asking_price on units
  for each row execute function log_unit_price_change();

-- Set a unit's asking price and record why (markdown / AI), in one call.
create or replace function set_unit_price(p_unit_id uuid, p_price numeric, p_source text, p_staff_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_price is null or p_price <= 0 then return false; end if;
  perform set_config('shoeboxx.price_source', coalesce(p_source, 'manual'), true);
  update units set asking_price = round(p_price, 2)
   where id = p_unit_id and status in ('available', 'reserved')
  returning id into v_id;
  if v_id is not null and p_staff_id is not null then
    update unit_price_changes set changed_by = p_staff_id
     where id = (select max(id) from unit_price_changes where unit_id = p_unit_id);
  end if;
  perform set_config('shoeboxx.price_source', '', true);
  return v_id is not null;
end;
$$;
revoke all on function set_unit_price(uuid, numeric, text, uuid) from public, anon, authenticated;
grant execute on function set_unit_price(uuid, numeric, text, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Suggestions + weekly reviews
-- ---------------------------------------------------------------------------
create table if not exists pricing_suggestions (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  kind         text not null,
  unit_id      uuid references units (id) on delete set null,
  product_id   uuid references products (id) on delete set null,
  trade_in_id  uuid references trade_ins (id) on delete set null,
  input        jsonb not null default '{}'::jsonb,
  output       jsonb not null default '{}'::jsonb,
  -- Claude model id, or 'rules' when the built-in formula answered.
  model        text not null,
  created_by   uuid,
  applied      boolean not null default false,
  applied_at   timestamptz,
  constraint pricing_suggestions_kind_check check (kind in ('listing', 'markdown', 'trade_in', 'label')),
  constraint pricing_suggestions_small check (pg_column_size(input) <= 65536 and pg_column_size(output) <= 32768)
);
create index if not exists pricing_suggestions_unit_idx on pricing_suggestions (unit_id, created_at desc) where unit_id is not null;
create index if not exists pricing_suggestions_kind_idx on pricing_suggestions (kind, created_at desc);

create table if not exists markdown_reviews (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  week_of     date not null unique,
  summary     text,
  -- [{ unit_id, title, size, grade, days_listed, current_price, steps: [{ after_days, price }], reason }]
  items       jsonb not null default '[]'::jsonb,
  model       text not null,
  constraint markdown_reviews_small check (pg_column_size(items) <= 262144)
);

alter table unit_price_changes  enable row level security;
alter table pricing_suggestions enable row level security;
alter table markdown_reviews    enable row level security;

drop policy if exists unit_price_changes_staff on unit_price_changes;
create policy unit_price_changes_staff on unit_price_changes
  for select to authenticated using (is_staff());

drop policy if exists pricing_suggestions_staff on pricing_suggestions;
create policy pricing_suggestions_staff on pricing_suggestions
  for select to authenticated using (has_perm('view_financials'));

drop policy if exists markdown_reviews_staff on markdown_reviews;
create policy markdown_reviews_staff on markdown_reviews
  for select to authenticated using (has_perm('view_financials'));

revoke all on table unit_price_changes, pricing_suggestions, markdown_reviews from anon, authenticated;
grant select on table unit_price_changes, pricing_suggestions, markdown_reviews to authenticated;
grant select, insert, update, delete on table unit_price_changes, pricing_suggestions, markdown_reviews to service_role;
