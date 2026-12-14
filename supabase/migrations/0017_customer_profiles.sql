-- ============================================================================
-- Customer profiles for the admin (Site v2 plan, "Customer database and
-- personalization").
--
--   * customer_summary — one row per customer with purchase count, lifetime
--     spend, first/last purchase, online vs in-store split, recent browsing
--     and sell/trade offers. The admin derives segments (VIP, Slipping,
--     Window shopper, Trade-in candidate) from it.
--     Owned by the migration role, so its WHERE clause is the gate: only staff
--     with manage_customers get rows (security_barrier stops caller filters
--     running first). Spend is the customer's total; no per-unit cost.
-- Idempotent.
-- ============================================================================

create index if not exists inquiries_email_lower_idx on inquiries (lower(email));

drop view if exists customer_summary;
create view customer_summary with (security_barrier = true) as
  select
    c.id,
    c.created_at,
    c.email,
    c.phone,
    c.full_name,
    c.user_id,
    c.shoe_sizes,
    c.apparel_sizes,
    c.email_opt_in,
    c.sms_opt_in,
    c.source,
    coalesce(s.purchases, 0)::int            as purchases,
    coalesce(s.spend, 0)::numeric(12, 2)     as spend,
    s.first_purchase_at,
    s.last_purchase_at,
    coalesce(s.online_purchases, 0)::int     as online_purchases,
    coalesce(s.in_store_purchases, 0)::int   as in_store_purchases,
    coalesce(e.views_30d, 0)::int            as views_30d,
    coalesce(e.views_total, 0)::int          as views_total,
    e.last_seen_at,
    coalesce(q.sell_offers, 0)::int          as sell_offers
  from customers c
  left join lateral (
    select count(*)                                          as purchases,
           sum(coalesce(u.sold_price, u.asking_price))       as spend,
           min(u.sold_at)                                    as first_purchase_at,
           max(u.sold_at)                                    as last_purchase_at,
           count(*) filter (where u.sale_channel = 'online')   as online_purchases,
           count(*) filter (where u.sale_channel = 'in_store') as in_store_purchases
      from units u
     where u.buyer_id = c.id and u.status = 'sold'
  ) s on true
  left join lateral (
    select count(*) filter (where ev.type = 'product_view' and ev.created_at > now() - interval '30 days') as views_30d,
           count(*) filter (where ev.type = 'product_view') as views_total,
           max(ev.created_at) as last_seen_at
      from customer_events ev
     where ev.customer_id = c.id
  ) e on true
  left join lateral (
    select count(*) as sell_offers
      from inquiries i
     where c.email is not null
       and lower(i.email) = c.email
       and i.type in ('sell', 'trade')
  ) q on true
  where has_perm('manage_customers');

revoke all on table customer_summary from anon, authenticated;
grant select on table customer_summary to authenticated, service_role;
