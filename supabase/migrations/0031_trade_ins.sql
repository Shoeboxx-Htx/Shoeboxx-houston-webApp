-- ============================================================================
-- Trade-ins (Site v2 plan, "Trade-ins (sell to the store)").
--
--   trade_ins — one pair a customer sells/trades to the store, with the
--               store's offer. Most start as a Sell/Trade offer from the
--               website (inquiry_id, photos live on the inquiry); staff can
--               also start one at the counter.
--
-- Flow:
--   draft -> offered (cash + store-credit amounts, private link emailed)
--         -> accepted (customer picks cash or credit; credit is written as a
--            PENDING trade_in ledger row — not spendable yet)
--            | declined | expired
--         -> completed (pair received: credit posts / cash paid)
--         -> canceled (any time before completed; pending credit is voided)
-- The store-credit offer is higher than cash (bonus set in the app) so the
-- money stays in the store.
--
-- Access: staff with manage_credit or manage_inquiries read; every write is
-- a server action (service_role) after the permission check, or one of the
-- SECURITY DEFINER functions below (service_role only). Customers act only
-- through their private offer link (token hash), via the server.
-- Idempotent: safe to run more than once.
-- ============================================================================

create table if not exists trade_ins (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  inquiry_id       uuid unique references inquiries (id) on delete set null,
  customer_id      uuid references customers (id) on delete set null,
  -- What it is (structured, so pricing can use it).
  item_text        text,
  brand            text,
  model            text,
  style_code       text,
  size             text,
  condition_grade  condition_grade,
  product_id       uuid references products (id) on delete set null,
  -- The offer.
  status           text not null default 'draft',
  cash_offer       numeric(10,2),
  credit_offer     numeric(10,2),
  note             text,           -- shown to the customer with the offer
  internal_note    text,           -- staff only
  suggestion       jsonb,          -- offer calculator snapshot (0032)
  token_hash       text unique,
  offered_at       timestamptz,
  expires_at       timestamptz,
  offered_by       uuid,
  -- The customer's answer.
  choice           text,
  decided_at       timestamptz,
  -- Drop-off / payout.
  completed_at     timestamptz,
  completed_by     uuid,
  credit_entry_id  uuid references credit_ledger (id) on delete set null,
  unit_id          uuid references units (id) on delete set null,
  constraint trade_ins_status_check check (status in ('draft', 'offered', 'accepted', 'declined', 'expired', 'completed', 'canceled')),
  constraint trade_ins_choice_check check (choice is null or choice in ('cash', 'credit')),
  constraint trade_ins_offer_sane check (
    (cash_offer is null or cash_offer >= 0) and (credit_offer is null or credit_offer >= 0)
    and (cash_offer is null or cash_offer <= 100000) and (credit_offer is null or credit_offer <= 100000)
  ),
  constraint trade_ins_offered_has_amounts check (
    status in ('draft', 'canceled') or (cash_offer is not null or credit_offer is not null)
  ),
  constraint trade_ins_text_len check (
    (item_text is null or length(item_text) <= 500)
    and (note is null or length(note) <= 1000)
    and (internal_note is null or length(internal_note) <= 2000)
    and (brand is null or length(brand) <= 60)
    and (model is null or length(model) <= 120)
    and (style_code is null or length(style_code) <= 40)
    and (size is null or length(size) <= 20)
  )
);

create index if not exists trade_ins_status_idx on trade_ins (status, created_at desc);
create index if not exists trade_ins_customer_idx on trade_ins (customer_id) where customer_id is not null;

drop trigger if exists trade_ins_updated_at on trade_ins;
create trigger trade_ins_updated_at
  before update on trade_ins
  for each row execute function set_updated_at();

alter table credit_ledger add column if not exists trade_in_id uuid references trade_ins (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Customer answers through the private link (server calls with the hash).
-- Returns the trade-in's status after the call.
-- ---------------------------------------------------------------------------
create or replace function accept_trade_offer(p_token_hash text, p_choice text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  t trade_ins%rowtype;
  v_entry uuid;
begin
  if p_choice not in ('cash', 'credit') then return 'invalid'; end if;
  select * into t from trade_ins where token_hash = p_token_hash for update;
  if t.id is null then return 'not_found'; end if;
  if t.status <> 'offered' then return t.status; end if;
  if t.expires_at is not null and t.expires_at < now() then
    update trade_ins set status = 'expired' where id = t.id;
    return 'expired';
  end if;
  if p_choice = 'cash' and t.cash_offer is null then return 'invalid'; end if;
  if p_choice = 'credit' and (t.credit_offer is null or t.customer_id is null) then return 'invalid'; end if;

  if p_choice = 'credit' and t.credit_offer > 0 then
    insert into credit_ledger (customer_id, amount_cents, reason, status, note, trade_in_id)
    values (t.customer_id, round(t.credit_offer * 100)::int, 'trade_in', 'pending',
            left('Trade-in: ' || coalesce(t.brand || ' ' || t.model, t.item_text, 'pair'), 500), t.id)
    returning id into v_entry;
  end if;

  update trade_ins
     set status = 'accepted', choice = p_choice, decided_at = now(), credit_entry_id = v_entry
   where id = t.id;
  return 'accepted';
end;
$$;

create or replace function decline_trade_offer(p_token_hash text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  t trade_ins%rowtype;
begin
  select * into t from trade_ins where token_hash = p_token_hash for update;
  if t.id is null then return 'not_found'; end if;
  if t.status <> 'offered' then return t.status; end if;
  update trade_ins set status = 'declined', decided_at = now() where id = t.id;
  return 'declined';
end;
$$;

-- Pair received: post the credit (or record the cash payout). Also handles a
-- counter trade-in decided on the spot (p_choice given, no pending row yet).
create or replace function complete_trade_in(
  p_trade_in_id uuid,
  p_staff_id    uuid,
  p_choice      text default null,
  p_unit_id     uuid default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  t trade_ins%rowtype;
  v_choice text;
  v_entry uuid;
begin
  select * into t from trade_ins where id = p_trade_in_id for update;
  if t.id is null then return 'not_found'; end if;
  if t.status = 'completed' then return 'completed'; end if;
  if t.status not in ('accepted', 'offered', 'draft') then return t.status; end if;

  v_choice := coalesce(t.choice, p_choice);
  if v_choice is null or v_choice not in ('cash', 'credit') then return 'invalid'; end if;
  -- An offer the customer hasn't answered can only be completed in person
  -- (staff record the choice at the counter).
  if t.status <> 'accepted' and p_choice is null then return 'invalid'; end if;

  if v_choice = 'credit' then
    if t.customer_id is null or coalesce(t.credit_offer, 0) <= 0 then return 'invalid'; end if;
    if t.credit_entry_id is not null then
      update credit_ledger set status = 'posted', posted_at = now(), voided_at = null
       where id = t.credit_entry_id and status <> 'posted';
      v_entry := t.credit_entry_id;
    else
      insert into credit_ledger (customer_id, amount_cents, reason, status, note, trade_in_id, created_by, posted_at)
      values (t.customer_id, round(t.credit_offer * 100)::int, 'trade_in', 'posted',
              left('Trade-in: ' || coalesce(t.brand || ' ' || t.model, t.item_text, 'pair'), 500), t.id, p_staff_id, now())
      returning id into v_entry;
    end if;
  elsif coalesce(t.cash_offer, 0) <= 0 then
    return 'invalid';
  end if;

  update trade_ins
     set status = 'completed', choice = v_choice, decided_at = coalesce(decided_at, now()),
         completed_at = now(), completed_by = p_staff_id, credit_entry_id = coalesce(v_entry, credit_entry_id),
         unit_id = coalesce(p_unit_id, unit_id)
   where id = t.id;
  return 'completed';
end;
$$;

-- Cancel (before completion): void any pending credit.
create or replace function cancel_trade_in(p_trade_in_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  t trade_ins%rowtype;
begin
  select * into t from trade_ins where id = p_trade_in_id for update;
  if t.id is null then return 'not_found'; end if;
  if t.status = 'completed' then return 'completed'; end if;
  if t.credit_entry_id is not null then
    update credit_ledger set status = 'void', voided_at = now()
     where id = t.credit_entry_id and status = 'pending';
  end if;
  update trade_ins set status = 'canceled', token_hash = null where id = t.id;
  return 'canceled';
end;
$$;

-- Lapse offers past their expiry (daily cron).
create or replace function expire_trade_offers()
returns int
language sql
security definer
set search_path = public
as $$
  with u as (
    update trade_ins set status = 'expired'
     where status = 'offered' and expires_at is not null and expires_at < now()
    returning 1
  )
  select count(*)::int from u;
$$;

revoke all on function accept_trade_offer(text, text) from public, anon, authenticated;
revoke all on function decline_trade_offer(text) from public, anon, authenticated;
revoke all on function complete_trade_in(uuid, uuid, text, uuid) from public, anon, authenticated;
revoke all on function cancel_trade_in(uuid) from public, anon, authenticated;
revoke all on function expire_trade_offers() from public, anon, authenticated;
grant execute on function accept_trade_offer(text, text) to service_role;
grant execute on function decline_trade_offer(text) to service_role;
grant execute on function complete_trade_in(uuid, uuid, text, uuid) to service_role;
grant execute on function cancel_trade_in(uuid) to service_role;
grant execute on function expire_trade_offers() to service_role;

-- ---------------------------------------------------------------------------
-- RLS + grants
-- ---------------------------------------------------------------------------
alter table trade_ins enable row level security;

drop policy if exists trade_ins_staff_read on trade_ins;
create policy trade_ins_staff_read on trade_ins
  for select to authenticated using (has_perm('manage_credit') or has_perm('manage_inquiries'));

revoke all on table trade_ins from anon, authenticated;
grant select on table trade_ins to authenticated;
grant select, insert, update, delete on table trade_ins to service_role;
