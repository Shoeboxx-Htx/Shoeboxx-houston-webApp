import "server-only";
import { getCheckoutFlags, getSiteUrl } from "@/lib/env";
import { getPostalAddress } from "@/lib/email/unsubscribe";
import type { ShopSettings } from "@/lib/shop";
import { shopAddressLine } from "@/lib/shop";
import { getStripe } from "@/lib/stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { WEBHOOK_EVENTS, keyMode, missingEvents, senderDomain, webhookPath } from "@/lib/setup-check-rules";

/** ok: working · todo: something is broken or off until fixed · note: worth knowing · off: optional, not set up */
export type CheckStatus = "ok" | "todo" | "note" | "off";

export interface SetupItem {
  title: string;
  status: CheckStatus;
  detail: string;
  link?: { href: string; label: string };
}

export interface SetupGroup {
  title: string;
  items: SetupItem[];
}

const set = (name: string) => !!process.env[name]?.trim();
const VERCEL_ENV = "Vercel → Settings → Environment Variables, then redeploy";

/** Every outside call is bounded so one slow service can't hang the page. */
async function within<T>(p: Promise<T>, ms = 8000): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        t = setTimeout(() => reject(new Error("no answer in time")), ms);
      }),
    ]);
  } finally {
    clearTimeout(t);
  }
}

const why = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 200);

/** One table or column from each database update, so a missed one is named. */
const DB_PIECES: { label: string; table: string; column: string }[] = [
  { label: "0016 customers", table: "customers", column: "id" },
  { label: "0019 swipe deck", table: "swipes", column: "id" },
  { label: "0020 shop settings", table: "shop_settings", column: "id" },
  { label: "0021 QR labels and in-store sales", table: "units", column: "label_code" },
  { label: "0022 order queue and holds", table: "unit_holds", column: "id" },
  { label: "0030 store credit", table: "credit_ledger", column: "id" },
  { label: "0031 trade-ins", table: "trade_ins", column: "id" },
  { label: "0033 social posts", table: "story_posts", column: "id" },
  { label: "0040 personalization", table: "personal_emails", column: "id" },
  { label: "0041 RFID", table: "rfid_tags", column: "id" },
  { label: "0042 quiet emails", table: "shop_settings", column: "auto_emails_enabled" },
  { label: "0050 product tags", table: "products", column: "style_tags" },
  { label: "0061 staff access", table: "shop_settings", column: "admin_hidden_pages" },
  { label: "0062 home page editor", table: "storefront_home", column: "id" },
];

async function database(): Promise<SetupItem> {
  const title = "Database updates";
  try {
    // Untyped on purpose: probing for things that may not exist.
    const db = createSupabaseAdminClient() as unknown as {
      from(t: string): { select(c: string): { limit(n: number): PromiseLike<{ error: { message: string } | null }> } };
    };
    const results = await within(
      Promise.all(DB_PIECES.map(async (p) => ({ p, error: (await db.from(p.table).select(p.column).limit(1)).error }))),
    );
    const missing = results.filter((r) => r.error);
    if (missing.length === DB_PIECES.length) {
      return { title, status: "todo", detail: `Couldn't read the database: ${missing[0].error!.message}. Check SUPABASE_SERVICE_ROLE_KEY.` };
    }
    if (missing.length === 0) return { title, status: "ok", detail: "Everything this version of the site needs is there." };
    return {
      title,
      status: "todo",
      detail: `Missing: ${missing.map((m) => m.p.label).join(", ")}. Run the latest update file in Supabase → SQL Editor.`,
    };
  } catch (err) {
    return { title, status: "todo", detail: `Couldn't check: ${why(err)}` };
  }
}

function siteAddress(host: string | null): SetupItem {
  const title = "Website address";
  const url = getSiteUrl();
  const siteHost = new URL(url).host;
  const link = { href: "https://vercel.com/dashboard", label: "Open Vercel" };
  if (host && host !== siteHost) {
    return {
      title,
      status: "todo",
      detail: `You're on ${host}, but QR labels, emails and checkout send people to ${siteHost}. If ${host} is the right one, set NEXT_PUBLIC_SITE_URL to https://${host} in ${VERCEL_ENV}.`,
      link,
    };
  }
  if (siteHost.endsWith(".vercel.app")) {
    return {
      title,
      status: "note",
      detail: `Still on ${siteHost}. Connect your own domain before printing a lot of QR labels, because the address is printed inside each code.`,
      link,
    };
  }
  return { title, status: "ok", detail: `QR labels, emails and checkout all use ${url}.` };
}

async function stripeItems(): Promise<SetupItem[]> {
  const mode = keyMode(process.env.STRIPE_SECRET_KEY);
  const link = (path: string, label: string) => ({
    href: `https://dashboard.stripe.com${mode === "test" ? "/test" : ""}${path}`,
    label,
  });
  if (!mode) {
    return [{ title: "Payments (Stripe)", status: "todo", detail: `No Stripe secret key. Add STRIPE_SECRET_KEY in ${VERCEL_ENV}.` }];
  }
  const items: SetupItem[] = [];
  const stripe = getStripe();
  const target = `${getSiteUrl()}${webhookPath}`;

  const [account, hooks, tax] = await Promise.allSettled([
    within(stripe.accounts.retrieveCurrent()),
    within(stripe.webhookEndpoints.list({ limit: 100 })),
    getCheckoutFlags().automaticTax ? within(stripe.tax.settings.retrieve()) : Promise.resolve(null),
  ]);

  if (account.status === "rejected") {
    items.push({ title: "Payments (Stripe)", status: "todo", detail: `Stripe didn't accept the key: ${why(account.reason)}`, link: link("/apikeys", "Open Stripe keys") });
  } else if (mode === "test") {
    items.push({ title: "Payments (Stripe)", status: "note", detail: "Connected in test mode. No real cards are charged; use card 4242 4242 4242 4242 to try a checkout.", link: link("/payments", "Open Stripe") });
  } else {
    items.push(
      account.value.charges_enabled
        ? { title: "Payments (Stripe)", status: "ok", detail: "Live: real cards are charged.", link: link("/payments", "Open Stripe") }
        : { title: "Payments (Stripe)", status: "todo", detail: "The live key works, but Stripe hasn't turned on charges for this account yet. Finish the account form.", link: link("/account/onboarding", "Finish in Stripe") },
    );
  }

  const hookTitle = "Stripe tells the site about sales";
  if (!set("STRIPE_WEBHOOK_SECRET")) {
    items.push({ title: hookTitle, status: "todo", detail: `Without this, paid orders never show up here. In Stripe add an endpoint for ${target}, then put its signing secret in STRIPE_WEBHOOK_SECRET (${VERCEL_ENV}).`, link: link("/webhooks", "Open webhooks") });
  } else if (hooks.status === "rejected") {
    items.push({ title: hookTitle, status: "note", detail: `The signing secret is set, but the endpoint couldn't be checked: ${why(hooks.reason)}`, link: link("/webhooks", "Open webhooks") });
  } else {
    const mine = hooks.value.data.filter((h) => h.url.replace(/\/+$/, "") === target);
    const live = mine.find((h) => h.status === "enabled");
    if (!live) {
      items.push({ title: hookTitle, status: "todo", detail: `${mine.length ? "The endpoint is switched off in Stripe." : "Stripe has no endpoint for this address."} It should be ${target}, sending: ${WEBHOOK_EVENTS.join(", ")}.`, link: link("/webhooks", "Open webhooks") });
    } else {
      const missing = missingEvents(live.enabled_events);
      items.push(
        missing.length
          ? { title: hookTitle, status: "todo", detail: `The endpoint is there but doesn't send: ${missing.join(", ")}. Add those events.`, link: link("/webhooks", "Open webhooks") }
          : { title: hookTitle, status: "ok", detail: "The endpoint is on and sends every event the site uses." },
      );
    }
  }

  if (!getCheckoutFlags().automaticTax) {
    items.push({ title: "Sales tax at checkout", status: "note", detail: "Off, so online card orders don't add sales tax. Register Texas in Stripe → Tax, then set STRIPE_AUTOMATIC_TAX to true. Do this before going live.", link: link("/settings/tax", "Open Stripe Tax") });
  } else if (tax.status === "fulfilled" && tax.value?.status === "active") {
    items.push({ title: "Sales tax at checkout", status: "ok", detail: "Stripe adds the right sales tax." });
  } else {
    items.push({ title: "Sales tax at checkout", status: "todo", detail: "Switched on here, but Stripe Tax isn't finished, so checkouts will fail. Finish it in Stripe or set STRIPE_AUTOMATIC_TAX to false.", link: link("/settings/tax", "Open Stripe Tax") });
  }
  if (getCheckoutFlags().requireTerms) {
    items.push({ title: "Terms checkbox", status: "note", detail: `Stripe can't tell us whether this is done: put ${getSiteUrl()}/terms as the Terms of service link under Public details. Until then buyers check out without the "I agree" box, which weakens you in a dispute.`, link: link("/settings/public", "Open public details") });
  }
  return items;
}

async function emailItems(shop: ShopSettings): Promise<SetupItem[]> {
  const title = "Email (Resend)";
  const link = { href: "https://resend.com/domains", label: "Open Resend" };
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!set("RESEND_API_KEY") || !from) {
    return [{ title, status: "todo", detail: `No emails go out: order confirmations, password resets, nothing. Add RESEND_API_KEY and RESEND_FROM_EMAIL in ${VERCEL_ENV}.`, link }];
  }
  const domain = senderDomain(from);
  const items: SetupItem[] = [];
  if (!domain) {
    items.push({ title, status: "todo", detail: `RESEND_FROM_EMAIL should look like "${shop.name} <orders@yourdomain.com>".`, link });
  } else if (domain === "resend.dev") {
    items.push({ title, status: "todo", detail: "Using Resend's test sender, which only reaches the Resend account's own inbox. Verify your domain in Resend, then use an address on it in RESEND_FROM_EMAIL.", link });
  } else {
    try {
      const res = await within(
        fetch("https://api.resend.com/domains", {
          headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}` },
          cache: "no-store",
        }),
      );
      const body = (await res.json().catch(() => null)) as { data?: { name: string; status: string }[]; name?: string } | null;
      if (body?.name === "restricted_api_key") {
        items.push({ title, status: "note", detail: `Sending as ${from}. This key can only send, so the domain can't be checked here. Use the test email below.`, link });
      } else if (!res.ok) {
        items.push({ title, status: "todo", detail: "Resend didn't accept the key. Make a new one and update RESEND_API_KEY.", link });
      } else {
        const match = body?.data?.find((d) => domain === d.name || domain.endsWith(`.${d.name}`));
        items.push(
          match?.status === "verified"
            ? { title, status: "ok", detail: `Sending as ${from}. The domain is verified.` }
            : { title, status: "todo", detail: match ? `${match.name} is added in Resend but not verified yet (${match.status}). Finish its DNS records.` : `${domain} isn't in this Resend account. Add and verify it there.`, link },
        );
      }
    } catch (err) {
      items.push({ title, status: "note", detail: `Couldn't reach Resend: ${why(err)}`, link });
    }
  }
  items.push({
    title: "Replies and alerts",
    status: "note",
    detail: `Customer replies go to ${shop.email}. Order, offer and dispute alerts go to ${process.env.INQUIRY_NOTIFY_EMAIL?.trim() || shop.email}. Make sure someone reads both.`,
    link: { href: "/admin/settings", label: "Change the shop email" },
  });
  return items;
}

async function shippingItem(shop: ShopSettings): Promise<SetupItem> {
  const title = "Shipping (Shippo)";
  const key = process.env.SHIPPO_API_KEY?.trim();
  const link = { href: "https://portal.goshippo.com/api-config", label: "Open Shippo" };
  if (process.env.SHIPPING_FALLBACK_RATES === "true" && !key) {
    return { title, status: "todo", detail: "Buyers are being charged made-up test rates. Remove SHIPPING_FALLBACK_RATES.", link };
  }
  if (!key) {
    return { title, status: "off", detail: `Not connected, so the shop only offers in-store pickup. Add SHIPPO_API_KEY in ${VERCEL_ENV} to offer shipping.`, link };
  }
  if (!shopAddressLine(shop)) {
    return { title, status: "todo", detail: "Connected, but there's no store address to ship from.", link: { href: "/admin/settings", label: "Add the address" } };
  }
  try {
    const res = await within(
      fetch("https://api.goshippo.com/addresses/?results=1", {
        headers: { Authorization: `ShippoToken ${key}` },
        cache: "no-store",
      }),
    );
    if (res.status === 401 || res.status === 403) {
      return { title, status: "todo", detail: "Shippo didn't accept the key. Copy it again from Shippo.", link };
    }
    if (!res.ok) return { title, status: "note", detail: `Shippo answered with an error (${res.status}). Try again later.`, link };
  } catch (err) {
    return { title, status: "note", detail: `Couldn't reach Shippo: ${why(err)}`, link };
  }
  return key.startsWith("shippo_test_")
    ? { title, status: "note", detail: "Connected with a test key. Labels are samples and can't be mailed.", link }
    : { title, status: "ok", detail: "Connected. Buyers see live rates and you can buy labels from Orders." };
}

function storeItems(shop: ShopSettings): SetupItem[] {
  const missing = [
    !shopAddressLine(shop) && "address",
    !shop.phone && "phone",
    !shop.hours && "hours",
    !shop.instagramUrl && "Instagram",
  ].filter((x): x is string => !!x);
  const link = { href: "/admin/settings", label: "Open Settings" };
  return [
    missing.length
      ? { title: "Store details", status: "todo", detail: `Still blank: ${missing.join(", ")}. Customers see these on the site, in emails and on their pickup pass.`, link }
      : { title: "Store details", status: "ok", detail: `${shopAddressLine(shop)} · ${shop.phone} · ${shop.hours}` },
    ...(getPostalAddress(shop)
      ? []
      : [{ title: "Marketing emails", status: "off" as const, detail: "Blocked until the store address is filled in (required by US law).", link }]),
  ];
}

function extraItems(): SetupItem[] {
  return [
    set("CRON_SECRET")
      ? { title: "Nightly cleanup", status: "ok", detail: "Runs once a day." }
      : { title: "Nightly cleanup", status: "todo", detail: `Not running. Add CRON_SECRET (any long random text) in ${VERCEL_ENV}, so only Vercel can start it.` },
    set("NEXT_PUBLIC_VAPID_PUBLIC_KEY") && set("VAPID_PRIVATE_KEY")
      ? { title: "Phone alerts for new orders", status: "ok", detail: "Turn them on per phone from Orders." }
      : { title: "Phone alerts for new orders", status: "off", detail: "Optional. Orders still show and chime while the admin is open." },
    set("ANTHROPIC_API_KEY")
      ? { title: "Box label reader", status: "ok", detail: "Add product can read a photo of the box." }
      : { title: "Box label reader", status: "off", detail: "Optional. You type the details, or scan the barcode." },
  ];
}

/** Everything the live site depends on, checked now. Never throws. */
export async function runSetupCheck(shop: ShopSettings, host: string | null): Promise<SetupGroup[]> {
  const [db, stripe, email, shipping] = await Promise.all([
    database(),
    stripeItems().catch((err): SetupItem[] => [{ title: "Payments (Stripe)", status: "todo", detail: `Couldn't check: ${why(err)}` }]),
    emailItems(shop),
    shippingItem(shop),
  ]);
  return [
    { title: "Site", items: [db, siteAddress(host), ...storeItems(shop)] },
    { title: "Payments", items: stripe },
    { title: "Email", items: email },
    { title: "Shipping", items: [shipping] },
    { title: "Extras", items: extraItems() },
  ];
}
