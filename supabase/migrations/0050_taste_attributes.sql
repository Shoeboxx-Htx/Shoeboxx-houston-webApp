-- ============================================================================
-- Taste attributes on styles (deeper customer taste profiles).
--
-- Brand counts alone say little ("9 of 12 Jordans" may really mean "likes
-- suede" or "likes the Travis Scott story"). These columns describe WHY a
-- style appeals so the taste model (src/lib/taste/*) can separate brand from
-- colors, materials, silhouette, collab/story and era.
--
-- All optional. When taste_source is null the app infers them at read time
-- from brand/model/colorway/description/tags (src/lib/taste/attributes.ts),
-- so the existing catalog works without retagging. Once staff save tags on a
-- product (taste_source = 'staff') the saved values win.
--
-- Descriptive only (no prices), so they're exposed on products_public.
-- Idempotent.
-- ============================================================================

alter table products
  add column if not exists silhouette    text check (silhouette is null or length(silhouette) <= 60),
  add column if not exists cut           text check (cut is null or cut in ('low', 'mid', 'high')),
  add column if not exists colors        text[] not null default '{}',
  add column if not exists materials     text[] not null default '{}',
  add column if not exists collaborator  text check (collaborator is null or length(collaborator) <= 60),
  add column if not exists story_tags    text[] not null default '{}',
  add column if not exists style_tags    text[] not null default '{}',
  add column if not exists release_year  smallint check (release_year is null or release_year between 1900 and 2100),
  add column if not exists taste_source  text check (taste_source is null or taste_source in ('staff'));

alter table products drop constraint if exists products_taste_arrays_small;
alter table products add constraint products_taste_arrays_small check (
  coalesce(array_length(colors, 1), 0) <= 8
  and coalesce(array_length(materials, 1), 0) <= 8
  and coalesce(array_length(story_tags, 1), 0) <= 10
  and coalesce(array_length(style_tags, 1), 0) <= 8
);

-- Appended so existing columns keep their order (create or replace view
-- can only add columns at the end).
create or replace view products_public as
  select id, created_at, brand, model, colorway, category, style_code,
         retail_price, description, tags, slug, hero_images, status, featured,
         comeback_price_new, comeback_price_used,
         silhouette, cut, colors, materials, collaborator, story_tags,
         style_tags, release_year, taste_source
  from products
  where status in ('live', 'archived');
revoke all on table products_public from anon, authenticated;
grant select on table products_public to anon, authenticated, service_role;
