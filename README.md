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
which never project those columns. `authenticated` == admin (auth is admin-only)
and has full access. `service_role` (bypasses RLS) is used **only** in the Stripe
webhook and privileged admin writes.

### Race safety (never oversell)

Enforced in Postgres, not JS (see `supabase/migrations/0001_init.sql`):

- `reserve_unit` — atomic conditional UPDATE; succeeds only if the unit is
  available (or its hold has lapsed) **and** the product is live. Concurrent
  buyers: exactly one wins.
- `confirm_unit_sale` — `reserved → sold`, atomic, called only from the
  signature-verified webhook.
- The reservation hold is **30 minutes** to match Stripe Checkout's 30-minute
  minimum session expiry, so the hold and the payable session lapse together. A
  `checkout.session.expired` webhook frees the hold immediately, and if a
  completed payment ever can't claim its unit it is **auto-refunded** and the
  order flagged `refunded_oversell`.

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
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Settings → API | public |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Settings → API | **server-only secret** |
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
| `npm run db:apply` | Apply migrations + seed to `DATABASE_URL` |
| `npm run verify:db` | Prove RLS + reservation race over the REST API |
| `npm run test:webhook` | End-to-end webhook test against a running dev server |
| `npm run gen:types` | Regenerate DB types (needs Docker + Supabase CLI) |

---

## Deployment (all free tiers)

### Supabase
1. Create a project. Apply migrations (`npm run db:push` or the SQL editor).
2. Run `setup-admin.mjs` against it to create the `product-images` bucket + admin.

### Vercel (Hobby)
1. Import the repo. Framework preset: Next.js.
2. Add all env vars from the table above (use your **production** Supabase +
   Stripe **live** keys when you go live; `NEXT_PUBLIC_SITE_URL` = your domain).
3. Deploy. Image uploads go **client → Supabase Storage** via signed URLs, so
   nothing hits Vercel's 4.5MB function-body limit.

### Stripe
1. Add a webhook endpoint: `https://<your-domain>/api/webhooks/stripe`, events
   `checkout.session.completed` and `checkout.session.expired`.
2. Put that endpoint's signing secret in `STRIPE_WEBHOOK_SECRET` on Vercel.

### Resend
Verify a sending domain, set `RESEND_API_KEY` + `RESEND_FROM_EMAIL`. Until then,
order confirmations and waitlist alerts are logged and skipped (checkout still
succeeds).

---

## Notes / trade-offs

- **Reservation window is 30 min, not 15** — Stripe's session-expiry floor is 30
  min; a shorter hold would open an oversell window. See "Race safety" above.
- **DB types are hand-maintained** (`src/lib/types/database.ts`) and kept in the
  codegen shape. They must be `type` aliases (not `interface`) or supabase-js
  infers every row as `never`.
- The seed ships with **no product images** — the storefront renders a designed
  brand-tile placeholder, and the owner adds real photos photo-first from admin.
