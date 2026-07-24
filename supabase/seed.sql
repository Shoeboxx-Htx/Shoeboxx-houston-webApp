-- ============================================================================
-- Shoeboxx Houston — dev seed (~16 products, varied conditions & states)
-- Images intentionally empty: the storefront renders a designed brand tile as
-- the placeholder, and real photos are added photo-first from the admin later.
-- Product IDs are looked up by slug in the unit inserts for readability.
-- ============================================================================

insert into products (brand, model, colorway, category, style_code, retail_price, description, tags, slug, status, featured) values
  ('Jordan', 'Air Jordan 1 Retro High OG', 'Chicago Lost & Found', 'sneakers', 'DZ5485-612', 180, 'The grail Chicago, aged-to-perfection detailing. A cornerstone of any rotation.', '{jordan,aj1,chicago,retro}', 'air-jordan-1-retro-high-og-chicago-lost-and-found', 'live', true),
  ('Jordan', 'Air Jordan 4 Retro', 'Bred Reimagined', 'sneakers', 'FV5029-006', 215, 'Black and Fire Red on premium tumbled leather. The Bred, reworked.', '{jordan,aj4,bred}', 'air-jordan-4-retro-bred-reimagined', 'live', false),
  ('Nike', 'Dunk Low', 'Panda', 'sneakers', 'DD1391-100', 115, 'The everyday two-tone workhorse. Goes with everything.', '{nike,dunk,panda}', 'nike-dunk-low-panda', 'live', false),
  ('Jordan', 'Travis Scott x Air Jordan 1 Low OG', 'Reverse Mocha', 'sneakers', 'DM7866-162', 150, 'The reversed swoosh, Cactus Jack branding, sail and mocha. Heat.', '{jordan,travis-scott,aj1-low,mocha}', 'travis-scott-air-jordan-1-low-og-reverse-mocha', 'live', true),
  ('New Balance', '550', 'White Green', 'sneakers', 'BB550WT1', 120, 'The court classic that never left. Clean green blocking.', '{new-balance,550}', 'new-balance-550-white-green', 'live', false),
  ('adidas', 'Samba OG', 'White Black', 'sneakers', 'B75807', 100, 'The indoor-soccer icon turned everyday staple. Gum sole, gold foil.', '{adidas,samba,terrace}', 'adidas-samba-og-white-black', 'live', false),
  ('adidas', 'Yeezy Boost 350 V2', 'Bone', 'sneakers', 'HQ6316', 230, 'Triple-clean monochrome Primeknit on a Boost sole.', '{adidas,yeezy,350}', 'adidas-yeezy-boost-350-v2-bone', 'live', false),
  ('Nike', 'Air Force 1 07', 'Triple White', 'sneakers', 'CW2288-111', 115, 'The undefeated blank canvas. Fresh out the box.', '{nike,air-force-1,af1}', 'nike-air-force-1-07-triple-white', 'live', false),
  ('Jordan', 'Air Jordan 11 Retro', 'Cherry', 'sneakers', 'CT8012-116', 235, 'Patent leather, white and varsity red. A holiday-season classic.', '{jordan,aj11,cherry}', 'air-jordan-11-retro-cherry', 'live', true),
  ('Nike', 'Kobe 6 Protro', 'Reverse Grinch', 'sneakers', 'FV4921-600', 190, 'Green mamba scales, reversed. A performance and collector favorite.', '{nike,kobe,protro}', 'nike-kobe-6-protro-reverse-grinch', 'live', false),
  ('Fear of God', 'Essentials Hoodie', 'Iron', 'apparel', null, 90, 'Heavyweight fleece, rubberized logo. The go-to layer.', '{fear-of-god,essentials,hoodie}', 'fear-of-god-essentials-hoodie-iron', 'live', false),
  ('Supreme', 'Box Logo Hoodie FW22', 'Black', 'apparel', null, 168, 'The most recognizable three letters in streetwear.', '{supreme,box-logo,fw22}', 'supreme-box-logo-hoodie-fw22-black', 'live', false),
  ('Denim Tears', 'The Cotton Wreath Sweatpants', 'Grey', 'apparel', null, 150, 'Tremaine Emory''s cotton-wreath motif. Culturally loaded, beautifully made.', '{denim-tears,sweatpants}', 'denim-tears-cotton-wreath-sweatpants-grey', 'live', false),
  ('Jordan', 'Air Jordan 3 Retro', 'White Cement Reimagined', 'sneakers', 'DN3707-100', 210, 'Elephant print, Nike Air on the heel. An all-timer.', '{jordan,aj3,white-cement}', 'air-jordan-3-retro-white-cement-reimagined', 'live', false),
  ('Nike', 'SB Dunk Low', 'Why So Sad?', 'sneakers', 'DX5549-400', 125, 'Dreamy pastel SB with a bluebird theme. (Staged drop.)', '{nike,sb,dunk}', 'nike-sb-dunk-low-why-so-sad', 'draft', false),
  ('adidas', 'Campus 00s', 'Dark Green', 'sneakers', 'HQ8707', 110, 'Chunky suede terrace shoe. Retired listing.', '{adidas,campus}', 'adidas-campus-00s-dark-green', 'archived', false);

-- ---------------------------------------------------------------------------
-- units
-- ---------------------------------------------------------------------------

-- 1) Chicago L&F — DS 9, DS 10, and a used 9/10 10.5 (CPO experience)
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='air-jordan-1-retro-high-og-chicago-lost-and-found'), 'M 9',   'DS',   null, 480, 300, '2026-06-02', 'available'),
  ((select id from products where slug='air-jordan-1-retro-high-og-chicago-lost-and-found'), 'M 10',  'DS',   null, 500, 300, '2026-06-02', 'available'),
  ((select id from products where slug='air-jordan-1-retro-high-og-chicago-lost-and-found'), 'M 10.5','9/10', 'Worn twice. Faint heel crease on the left toe box, no separation. Original box and extra laces included.', 360, 240, '2026-05-18', 'available');

-- 2) AJ4 Bred Reimagined — true 1 of 1
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='air-jordan-4-retro-bred-reimagined'), 'M 10.5', 'DS', null, 420, 285, '2026-07-01', 'available');

-- 3) Dunk Panda — DS 9 + VNDS 10
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='nike-dunk-low-panda'), 'M 9',  'DS',   null, 135, 95, '2026-06-20', 'available'),
  ((select id from products where slug='nike-dunk-low-panda'), 'M 10', 'VNDS', 'Tried on indoors once. Indistinguishable from new. Full box.', 115, 90, '2026-06-11', 'available');

-- 4) Travis Scott AJ1 Low Reverse Mocha — 1 of 1, high heat
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='travis-scott-air-jordan-1-low-og-reverse-mocha'), 'M 9.5', 'DS', null, 1450, 900, '2026-06-28', 'available');

-- 5) NB 550 — used 8/10 with documented wear
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='new-balance-550-white-green'), 'M 10', '8/10', 'Worn a handful of times. Light creasing across both toe boxes and a small scuff on the right medial side (pictured). Soles clean. Box included.', 95, 55, '2026-05-30', 'available');

-- 6) Samba OG — three DS sizes
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='adidas-samba-og-white-black'), 'M 9',  'DS', null, 110, 70, '2026-07-05', 'available'),
  ((select id from products where slug='adidas-samba-og-white-black'), 'M 10', 'DS', null, 110, 70, '2026-07-05', 'available'),
  ((select id from products where slug='adidas-samba-og-white-black'), 'M 11', 'DS', null, 110, 70, '2026-07-05', 'available');

-- 7) Yeezy 350 Bone — VNDS 1 of 1
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='adidas-yeezy-boost-350-v2-bone'), 'M 10', 'VNDS', 'Worn once. No visible wear on the Primeknit or Boost. Original box.', 210, 150, '2026-06-15', 'available');

-- 8) AF1 Triple White — DS 1 of 1
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='nike-air-force-1-07-triple-white'), 'M 10', 'DS', null, 105, 72, '2026-07-08', 'available');

-- 9) AJ11 Cherry — DS 11 + used 9/10 12
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='air-jordan-11-retro-cherry'), 'M 11', 'DS',   null, 260, 175, '2026-06-25', 'available'),
  ((select id from products where slug='air-jordan-11-retro-cherry'), 'M 12', '9/10', 'Worn twice indoors. Patent leather flawless, very light sole wear. Box included.', 190, 150, '2026-06-01', 'available');

-- 10) Kobe 6 Reverse Grinch — DS 1 of 1
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='nike-kobe-6-protro-reverse-grinch'), 'M 10.5', 'DS', null, 340, 220, '2026-07-02', 'available');

-- 11) FoG Essentials Hoodie — DS M + DS L
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='fear-of-god-essentials-hoodie-iron'), 'M', 'DS', null, 90, 55, '2026-07-06', 'available'),
  ((select id from products where slug='fear-of-god-essentials-hoodie-iron'), 'L', 'DS', null, 90, 55, '2026-07-06', 'available');

-- 12) Supreme Box Logo — VNDS 1 of 1
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='supreme-box-logo-hoodie-fw22-black'), 'L', 'VNDS', 'Worn once, washed cold once per care. No cracking on the logo, no pilling. Excellent condition.', 320, 210, '2026-05-22', 'available');

-- 13) Denim Tears Sweatpants — DS 1 of 1
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='denim-tears-cotton-wreath-sweatpants-grey'), 'XL', 'DS', null, 150, 95, '2026-07-04', 'available');

-- 14) AJ3 White Cement — LIVE but its only unit is SOLD (in-store).
--     Proves: vanishes from browsing, but a direct link shows the Sold page.
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status, sale_channel, sold_price, sold_price_estimated, sold_at) values
  ((select id from products where slug='air-jordan-3-retro-white-cement-reimagined'), 'M 10', 'DS', null, 230, 160, '2026-05-10', 'sold', 'in_store', 230, true, '2026-06-14');

-- 15) SB Dunk — DRAFT product, unit exists but must be invisible publicly.
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status) values
  ((select id from products where slug='nike-sb-dunk-low-why-so-sad'), 'M 9', 'DS', null, 180, 120, '2026-07-10', 'available');

-- 16) Campus 00s — ARCHIVED, unit sold online previously.
insert into units (product_id, size, condition_grade, condition_notes, asking_price, cost_basis, acquired_at, status, sale_channel, sold_price, sold_price_estimated, sold_at) values
  ((select id from products where slug='adidas-campus-00s-dark-green'), 'M 9.5', 'DS', null, 110, 68, '2026-04-20', 'sold', 'online', 110, false, '2026-05-05');

-- A couple of open waitlist entries (demand signal for the admin board).
insert into waitlist_entries (email, product_id, size) values
  ('sizerunner@example.com', (select id from products where slug='travis-scott-air-jordan-1-low-og-reverse-mocha'), 'M 10'),
  ('houstonheat@example.com', (select id from products where slug='air-jordan-1-retro-high-og-chicago-lost-and-found'), 'M 11'),
  ('anysize@example.com', (select id from products where slug='nike-kobe-6-protro-reverse-grinch'), null);

-- DEMO images (generic open-license stand-ins; uploaded by scripts/seed-images.mjs).
-- The owner replaces these with real product photos from the admin.
update products set hero_images = '{seed/aj1-chicago.jpg,seed/aj1-chicago-2.jpg}' where slug='air-jordan-1-retro-high-og-chicago-lost-and-found';
update products set hero_images = '{seed/dunk-panda.jpg}'   where slug='nike-dunk-low-panda';
update products set hero_images = '{seed/travis-mocha.jpg}' where slug='travis-scott-air-jordan-1-low-og-reverse-mocha';
update products set hero_images = '{seed/samba.jpg}'        where slug='adidas-samba-og-white-black';
update products set hero_images = '{seed/af1-white.jpg}'    where slug='nike-air-force-1-07-triple-white';
update products set hero_images = '{seed/aj11-cherry.jpg}'  where slug='air-jordan-11-retro-cherry';
