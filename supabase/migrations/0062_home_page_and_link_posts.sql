-- ============================================================================
-- 0062 Home page the shop controls + link-only social posts.
--
-- 1. storefront_home: one row (id = 1) holding the home page layout as JSON:
--    the hero (auto / a chosen pair / the logo, headline, button), which
--    sections show and in what order, custom product rows, and how personal
--    the page may get. Edited at /admin/home-page by the owner or staff with
--    manage_marketing (server action, service_role, after Zod validation).
--    The storefront reads it through storefront_home_public. Nothing in it is
--    private. The app falls back to built-in defaults when the row is empty
--    or this migration hasn't run yet.
--
-- 2. story_posts.template gains 'link': a tracked short link to any page on
--    the site (the shop, a brand, Sell to us, the home page for a bio link)
--    without picking pairs. Link posts may have no products.
--
-- Idempotent.
-- ============================================================================

create table if not exists storefront_home (
  id          smallint primary key default 1 check (id = 1),
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  layout      jsonb not null default '{}'::jsonb,
  constraint storefront_home_layout_object check (jsonb_typeof(layout) = 'object'),
  constraint storefront_home_layout_size check (octet_length(layout::text) <= 32768)
);

insert into storefront_home (id) values (1) on conflict (id) do nothing;

drop trigger if exists storefront_home_updated_at on storefront_home;
create trigger storefront_home_updated_at
  before update on storefront_home
  for each row execute function set_updated_at();

alter table storefront_home enable row level security;

-- Staff who can edit it may read the base table; everyone else uses the view.
drop policy if exists storefront_home_staff_read on storefront_home;
create policy storefront_home_staff_read on storefront_home
  for select to authenticated using (has_perm('manage_marketing'));

revoke all on table storefront_home from anon, authenticated;
grant select on table storefront_home to authenticated;
grant select, insert, update on table storefront_home to service_role;

drop view if exists storefront_home_public;
create view storefront_home_public as
  select id, updated_at, layout
    from storefront_home
   where id = 1;

revoke all on table storefront_home_public from anon, authenticated;
grant select on table storefront_home_public to anon, authenticated, service_role;

-- ---------------------------------------------------------------- link posts
alter table story_posts drop constraint if exists story_posts_template_check;
alter table story_posts add constraint story_posts_template_check
  check (template in ('single', 'multi', 'price_drop', 'link'));

alter table story_posts drop constraint if exists story_posts_sizes;
alter table story_posts add constraint story_posts_sizes check (
  cardinality(product_ids) between (case when template = 'link' then 0 else 1 end) and 6
  and cardinality(unit_ids) <= 6
);

-- Short links only ever go to this site. The old check let "//other.site"
-- through, which browsers read as another website (open redirect). Commas
-- and "+" are allowed now for multi-value shop filters (?brand=Nike,Jordan).
-- NOT VALID: enforced for new and edited rows without failing on old ones.
alter table story_posts drop constraint if exists story_posts_target_path;
alter table story_posts add constraint story_posts_target_path
  check (target_path ~ '^/[A-Za-z0-9/_?=&%.,+-]*$' and target_path !~ '^//' and length(target_path) <= 300) not valid;
