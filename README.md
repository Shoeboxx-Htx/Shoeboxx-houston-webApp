# Shoeboxx Houston

Production e-commerce for a Houston sneaker & designer-apparel reseller. Built
for one-of-one inventory: thin, fast-cycling stock where most items are a single
pair in a single size. New + certified pre-owned, online (Stripe) and in-store.

**Stack:** Next.js 16 (App Router, TS strict) · Tailwind v4 + shadcn/ui · Motion ·
Supabase (Postgres / Auth / Storage) · Stripe Checkout + webhooks · Resend ·
Zod · recharts. Runs free on Vercel Hobby + Supabase free tier.

---

## The data model (the important part)

Inventory is modelled as **individual physical items**, not `product → quantity`:

- **`products`** — the catalog entry (brand, model, colorway, category, slug,
  status `draft|live|archived`, `featured`).
- **`units`** — one row per physical item (size, condition grade, asking price,
  private `cost_basis`, photos, status `available|reserved|sold|removed`). Each
  is effectively one-of-one.
- **`orders`** — one online order == one unit. **`waitlist_entries`**,
  **`drop_subscribers`**, **`inquiries`** — demand capture & contact.

A product is purchasable when it's `live` **and** has ≥1 `available` unit. When
the last available unit sells, it vanishes from browsing automatically; a direct
link to a sold-out product shows a minimal **Sold** page (never a 404, never a
sold price).

### Security posture (RLS)

RLS **denies by default**. The `anon` role has *no* select policy on base
tables, so `cost_basis` and `sold_price` are physically unreachable by the
public — the storefront reads only the `products_public` / `units_public` views,
which never project those columns. Customers can sign up, so being signed in is
not admin: staff access requires `profiles.role` = `owner`/`staff` (enforced by
`is_staff()` in RLS and `requireAdmin()` in server actions). `service_role`
(bypasses RLS) is used **only** server-side: the Stripe webhook, checkout
reservations, and privileged admin writes. The inventory functions are locked to
the server or check the caller's permission (`0007_security_hardening.sql`).

### Race safety (never oversell)

Enforced in Postgres, not JS (see `supabase/migrations/0001_init.sql` and
`0013_launch_blockers.sql`):

- `reserve_unit_hold` — atomic conditional UPDATE; succeeds only if the unit is
  available (or its hold has lapsed) **and** the product is live, and returns a
  random **hold token**. Concurrent buyers: exactly one wins. The token rides in
  the Checkout Session metadata (`hold_id`).
- `release_unit_hold` — frees a hold only if it is still *that* token's hold, so
  a late `checkout.session.expired` can never free a newer buyer's hold.
- `confirm_unit_sale_hold` — `reserved → sold` for the matching hold (or a
  lapsed hold whose unit nobody else took), atomic, called only from the
  signature-verified webhook.
- The reservation hold is **30 minutes** to match Stripe Checkout's 30-minute
  minimum session expiry, so the hold and the payable session lapse together. A
  `checkout.session.expired` webhook frees the hold immediately, and if a
  completed payment ever can't claim its unit it is **auto-refunded** and the
  order flagged `refunded_oversell`.

### Private prices

`cost_basis` and `sold_price` are not selectable by API users at all (column
grants). Staff with the `view_financials` permission read them through the
`units_financials` view; a trigger stops anyone else from writing them. The
public `units_public` view shows a price only for **available** units, so sold
prices never reach the browser. Each admin area's tables require that area's
permission in RLS, not just in the app.

---

## Local development

### 1. Prerequisites

Node 20+, a Supabase project, a Stripe account (test mode), and (optional for
email) a Resend account.

### 2. Install & configure

```bash
npm install
cp .env.example .env.local   # then fill in the values below
```

Environment variables (`.env.local`):

| Var | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Settings → API | |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Settings → API Keys → **Publishable key** (`sb_publishable_…`) | public |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Settings → API Keys → **Secret key** (`sb_secret_…`) | **server-only secret** |
| `NEXT_PUBLIC_SITE_URL` | your URL | `http://localhost:3000` locally |
| `STRIPE_SECRET_KEY` | Stripe → Developers → API keys | `sk_test_…` |
| `STRIPE_WEBHOOK_SECRET` | `stripe listen` / dashboard | `whsec_…` |
| `RESEND_API_KEY` | Resend | optional — email is best-effort without it |
| `RESEND_FROM_EMAIL` | Resend verified sender | e.g. `Shoeboxx <orders@yourdomain>` |
| `DATABASE_URL` | Supabase → Connect → Session pooler | only for the DB scripts below |

### 3. Apply the schema, seed, and admin

```bash
# Apply migrations + seed (~16 realistic products) to your DB:
npm run db:apply

# Create the Storage bucket + your admin login:
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='choose-a-strong-one' node scripts/setup-admin.mjs
```

> Prefer the Supabase CLI? `supabase link --project-ref <ref>` then
> `npm run db:push`, and apply `supabase/seed.sql` via the SQL editor.

### 4. Run

```bash
npm run dev
```

- Storefront: http://localhost:3000
- Admin: http://localhost:3000/admin (log in with the credentials above)

### 5. Stripe webhooks (local)

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

Copy the printed `whsec_…` into `STRIPE_WEBHOOK_SECRET` and restart `dev`.
Use test card `4242 4242 4242 4242`, any future expiry / CVC.

---

## Scripts

| Script | Does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Vitest money-path tests (needs `DATABASE_URL`) |
| `npm run db:apply` | **Dev only — drops all tables first.** Re-applies migrations + seed to `DATABASE_URL` |
| `npm run verify:db` | Prove RLS + reservation race over the REST API |
| `npm run test:webhook` | End-to-end webhook test against a running dev server |
| `npm run gen:types` | Regenerate DB types (needs Docker + Supabase CLI) |

---

## Deployment (production)

> Plans: a store that takes payments needs **Vercel Pro** (Hobby is
> non-commercial only). **Supabase Pro** is strongly recommended — free
> projects pause after a week idle and have no automatic backups.
> Create every account in the **business owner's** name (Stripe payouts go to
> whoever owns the Stripe account).

### Supabase
1. Create a project in a US East region (match your Vercel function region).
2. Apply migrations **0001 → 0011 in order**: `supabase link --project-ref <ref>`
   then `npm run db:push` (or paste each file into the SQL editor). `0011` makes
   table privileges explicit — required on new projects.
3. **Don't** run `supabase/seed.sql` (demo products) and **never** run
   `npm run db:apply` against production (it drops every table first).
4. Run `setup-admin.mjs` once against it (point `.env.local` at production for
   that run) to create the `product-images` bucket + the owner login.
5. Auth → URL Configuration: Site URL = `https://<your-domain>`. Auth → Email:
   minimum password length 8.

### Vercel
1. Import the repo. Framework preset: Next.js. Set the function region to
   match Supabase.
2. Add all env vars from the table above plus `SHOP_POSTAL_ADDRESS`,
   `INQUIRY_NOTIFY_EMAIL`, and `CRON_SECRET` (see `.env.example`). Use Stripe
   **test** keys first, **live** keys at launch. `NEXT_PUBLIC_SITE_URL` must be
   your exact domain (`https://…`, no trailing slash) — it's used in emails.
3. Deploy. Image uploads go **client → Supabase Storage** via signed URLs, so
   nothing hits Vercel's 4.5MB function-body limit.

### Stripe
1. Add a webhook endpoint: `https://<your-domain>/api/webhooks/stripe`, events
   `checkout.session.completed`, `checkout.session.expired`,
   `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `charge.dispute.created`,
   `charge.dispute.updated` and `charge.dispute.closed`. Test and live mode
   have **different** signing secrets.
2. Put that endpoint's signing secret in `STRIPE_WEBHOOK_SECRET` on Vercel.
3. Before the first live sale, in the Stripe Dashboard (owner's account):
   - **Settings → Public details**: add the Terms URL (`https://<domain>/terms`).
     Checkout requires a Terms checkbox and fails without it (set
     `STRIPE_REQUIRE_TERMS=false` only as a stopgap).
   - **Settings → Public details**: statement descriptor `SHOEBOXX HOUSTON`.
   - **Tax**: add the Texas registration and the shop's origin address, then
     set `STRIPE_AUTOMATIC_TAX=true`.
   Fraud protection lives in `src/lib/checkout-options.ts`: 3D Secure is forced
   at or above `THREE_DS_THRESHOLD_USD` ($150), and every order stores dispute
   evidence (billing address, IP, Terms time, 3DS result, card, a frozen copy
   of the pair's photos/condition). Disputes are recorded on the order and
   emailed to `INQUIRY_NOTIFY_EMAIL` the day they open.
4. Checkout asks for **card** only (Apple Pay / Google Pay ride on card).
   Delayed methods (ACH etc.) don't fit the 30-minute hold; add other instant
   methods (e.g. Klarna) in `payment_method_types` deliberately, after
   enabling them in the Stripe Dashboard.

### Pickup and shipping
- **In-store pickup is always offered** and shown first as the fastest option.
  Fill in the store address, phone and hours in `STORE`
  (`src/lib/constants.ts`); pickup emails and the product page use them.
- Staff work pickups from **Admin → Orders → Pickup**: "Ready for pickup"
  emails the buyer; "Hand over" requires checking photo ID against the
  cardholder name, and the database refuses `picked_up` without that logged
  check (dispute evidence).
- **Shipping is priced live** (Shippo) by package weight (`SHIP_PACKAGES`),
  distance from the store ZIP and the speed the buyer picks. Set
  `SHIPPO_API_KEY`; without it shipping is off and buyers see pickup only.
  The quote is re-checked on the server before payment, and an order whose
  Stripe shipping ZIP differs from the quoted ZIP is flagged in admin.

### Resend
Verify a sending domain (SPF/DKIM + DMARC), set `RESEND_API_KEY` +
`RESEND_FROM_EMAIL`. Until then, emails only reach the Resend account owner —
customers get no confirmations, shipping notices, or password resets.

---

## Notes / trade-offs

- **Reservation window is 30 min, not 15** — Stripe's session-expiry floor is 30
  min; a shorter hold would open an oversell window. See "Race safety" above.
- **DB types are hand-maintained** (`src/lib/types/database.ts`) and kept in the
  codegen shape. They must be `type` aliases (not `interface`) or supabase-js
  infers every row as `never`.
- The seed ships with **no product images** — the storefront renders a designed
  brand-tile placeholder, and the owner adds real photos photo-first from admin.
