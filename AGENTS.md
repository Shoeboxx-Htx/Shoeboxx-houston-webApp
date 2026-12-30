<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Shoeboxx Houston — engineering notes

Production e-commerce for a sneaker/designer reseller. Real business going live.
Stack: Next.js 16 App Router · TS strict · Tailwind v4 + shadcn · Motion ·
Supabase · Stripe Checkout + webhooks · Resend · Zod · recharts. Production
runs on Vercel Pro + Supabase Pro (Vercel Hobby is non-commercial only).
Auth/session refresh lives in `src/proxy.ts` (Next 16 renamed middleware).

## Data model (the important part)
Inventory is **individual physical items**, not `product -> quantity`:
- `products` — catalog entry (brand/model/colorway/slug/status/featured).
- `units` — one row per physical item (size, condition grade, prices, photos,
  status). Effectively one-of-one.
- `orders` — one online order == one unit. `waitlist_entries` — demand capture.

A product is purchasable when `live` AND has ≥1 `available` unit. When the last
available unit sells it vanishes from browsing (filter on available units, no
status change). Direct URL to a sold-out product → minimal Sold page, never 404.
Sold prices are NEVER shown publicly.

## Security (non-negotiable)
- RLS denies by default. `anon` has NO select policy on base tables.
- Public reads go through views `products_public` / `units_public`, which never
  project `cost_basis` or `sold_price`.
- `authenticated` is NOT admin — customers sign up publicly. Staff access is
  `profiles.role` owner/staff (`is_staff()` in RLS, `requireAdmin()` in actions).
  `service_role` (bypasses RLS) is used ONLY in the Stripe webhook, checkout
  reservation, privileged admin writes, and server-side customer-data writes
  (identity/events/Hunt List/swipes in `src/lib/customers/*`, always after Zod
  validation + throttling), via `src/lib/supabase/admin.ts` (`server-only`).
  Never send cost_basis to a client.
- Table privileges are explicit (0011) — Supabase no longer auto-grants. Every
  migration that creates a table must `enable row level security`, add
  policies, and `grant` exactly what anon/authenticated need (new tables
  default to service_role only). anon only ever gets INSERT on public forms and
  SELECT on `*_public` views.
- SECURITY DEFINER functions bypass RLS: every one must either be granted to
  `service_role` only or check the caller's role inside (see 0007). Never grant
  one to `anon`/`authenticated` without a check.

## Race safety (see supabase/migrations/0001_init.sql, 0013)
DB enforces it, not JS. `reserve_unit_hold` = SECURITY DEFINER conditional
UPDATE (succeeds only if available OR reservation expired, AND product live)
that returns a hold token; racers match 0 rows. The token goes in the Checkout
Session metadata (`hold_id`). `release_unit_hold` / `confirm_unit_sale_hold`
only act on the matching hold (never release a hold by unit id alone).
`mark_unit_sold_instore` (asking-price fallback flagged estimated).
`release_expired_reservations` = lazy cleanup (Vercel Hobby cron is daily only,
so expiry is enforced inline in `reserve_unit_hold`, not by a timed job).
`cost_basis`/`sold_price` are column-revoked from `authenticated`; read them via
`units_financials` (view_financials only). Never `select("*")` from `units`
with a user client — list columns.

## Customers (0016+)
`customers` = one person (email and/or E.164 phone, optional login). Shoppers
are resolved by `currentShopper()` (login → signed `sbx_cid` cookie → anon
`sbx_aid` cookie link). `identifyShopper()` find-or-creates via
`upsert_customer` and folds the anon history in. Sales set `units.buyer_id`.
Opt-ins: only the customer can turn one ON (DB trigger); every change is logged
in `customer_consents`. Staff need `manage_customers`. Sizes are free text —
compare with `normalizeSize()` (`src/lib/sizes.ts`).

## Personalization (0040) and RFID (0041)
Rules + guardrails: `src/lib/personalize/README.md` (reorder only, same price
for everyone, consent + unsubscribe on every personal email, daily cron
schedules sends via Resend `scheduledAt`). RFID: `docs/rfid.md`; tags live in
`rfid_tags` (many per unit, EPC hex upper-case), decoded with `epc-tds` in
`src/lib/rfid/epc.ts`; counts ingest through `record_rfid_reads()`.

## Admin menu and dates (0063)
`src/lib/admin-nav.ts` is the whole menu. Pages marked `extra` (RFID, Drops...)
are off until the owner switches them on in Settings; `admin_hidden_pages` NULL
means "use the default". `/admin/setup` checks the live wiring. Show dates with
`shopTime()` / `useShopTime()` (`src/lib/shop-time.ts`), never a bare
`toLocaleString()` (server is UTC: wrong hour + hydration errors).

## Fulfillment (0015)
Every order is `fulfillment_method` ship or pickup. Pickup is always offered.
Shipping quotes come from `src/lib/shipping-rates.ts` and are re-quoted
server-side in checkout (never trust a client price). `picked_up` requires a
logged ID check (`orders_pickup_needs_id_check`).

## Conventions
- TS strict, no `any`. Zod-validate every server action + the webhook payload.
- Enums live in `src/lib/constants.ts` and MUST match the Postgres enums.
- Fonts: Anton (`font-display`) + Hanken Grotesk (body). Prices use tabular figs
  (`.price`/`.tnum`). Gold is precious — CTAs/prices/badges/active states only.
  Storefront dark by default; admin uses `.admin-theme`.
- Regenerate DB types after schema changes: `npm run gen:types`.
- Hosting/repo: GitHub `Shoeboxx-Htx/Shoeboxx-houston-webApp`, deployed by the
  shop's Vercel account. While that account is on Hobby, Vercel only builds
  commits **authored** by the account owner — commit as `Shoeboxx-Htx
  <shoeboxxhouston@gmail.com>` (set repo-locally via `git config`), or the
  deployment is blocked. Upgrading the team to Pro (required for a store)
  lifts this.
- Setup: `.env.example` → `.env.local`; `supabase link --project-ref <ref>`;
  `npm run db:push`; apply `supabase/seed.sql`.
