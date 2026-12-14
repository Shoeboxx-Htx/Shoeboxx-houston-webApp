-- ============================================================================
-- Story post generator + tracked short links (Site v2 plan, "Story posts").
--
--   story_posts  — one Instagram story post made in the admin: template
--                  (single pair, multi-pair drop, price drop), the pairs it
--                  shows, and its short link code (/s/x7k2) for the link
--                  sticker.
--   story_clicks — one row per tap on the short link (no IP stored; a daily
--                  salted hash counts unique visitors).
--   orders.story_post_id — the post that brought the buyer (last story link
--                  they tapped within 7 days), so the admin shows sales per post.
--
-- Access: staff with the new manage_marketing permission. Clicks are written
-- by the server (service_role) from the /s/<code> redirect.
-- Idempotent: safe to run more than once.
-- ============================================================================

create table if not exists story_posts (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  created_by   uuid,
  code         text not null unique,
  template     text not null,
  headline     text,
  product_ids  uuid[] not null default '{}',
  unit_ids     uuid[] not null default '{}',
  -- Where the link goes (a path on this site).
  target_path  text not null,
  -- Price-drop posts remember the old price shown.
  was_price    numeric(10,2),
  archived     boolean not null default false,
  constraint story_posts_code_format check (code ~ '^[a-z0-9]{4,8}$'),
  constraint story_posts_template_check check (template in ('single', 'multi', 'price_drop')),
  constraint story_posts_target_path check (target_path ~ '^/[A-Za-z0-9/_?=&%.-]*$' and length(target_path) <= 300),
  constraint story_posts_headline_len check (headline is null or length(headline) <= 80),
  constraint story_posts_sizes check (cardinality(product_ids) between 1 and 6 and cardinality(unit_ids) <= 6)
);
create index if not exists story_posts_created_idx on story_posts (created_at desc);

create table if not exists story_clicks (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  post_id      uuid not null references story_posts (id) on delete cascade,
  visitor_hash text,
  anon_id      uuid
);
create index if not exists story_clicks_post_idx on story_clicks (post_id, created_at desc);

alter table orders add column if not exists story_post_id uuid references story_posts (id) on delete set null;
create index if not exists orders_story_post_idx on orders (story_post_id) where story_post_id is not null;

-- Per-post numbers for the admin. Revenue only for view_financials.
drop view if exists story_post_stats;
create view story_post_stats with (security_barrier = true) as
  select p.id as post_id,
         (select count(*) from story_clicks c where c.post_id = p.id)::bigint as clicks,
         (select count(distinct coalesce(c.visitor_hash, c.anon_id::text)) from story_clicks c where c.post_id = p.id)::bigint as visitors,
         (select count(*) from orders o where o.story_post_id = p.id and o.payment_status = 'paid')::bigint as orders,
         case when has_perm('view_financials')
              then (select coalesce(sum(o.subtotal), 0) from orders o where o.story_post_id = p.id and o.payment_status = 'paid')
         end as revenue
    from story_posts p
   where has_perm('manage_marketing');

alter table story_posts  enable row level security;
alter table story_clicks enable row level security;

drop policy if exists story_posts_staff on story_posts;
create policy story_posts_staff on story_posts
  for select to authenticated using (has_perm('manage_marketing'));

drop policy if exists story_clicks_staff on story_clicks;
create policy story_clicks_staff on story_clicks
  for select to authenticated using (has_perm('manage_marketing'));

revoke all on table story_posts, story_clicks, story_post_stats from anon, authenticated;
grant select on table story_posts, story_clicks, story_post_stats to authenticated;
grant select, insert, update, delete on table story_posts, story_clicks to service_role;
grant select on table story_post_stats to service_role;
