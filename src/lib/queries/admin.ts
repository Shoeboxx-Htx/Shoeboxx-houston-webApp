import { createSupabaseServerClient } from "@/lib/supabase/server";
import { INQUIRY_PHOTOS_BUCKET, type FulfillmentMethod, type FulfillmentStatus, type ProductStatus, type UnitStatus } from "@/lib/constants";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** A unit row as the admin sees it (includes private fields). */
export interface AdminUnit {
  id: string;
  size: string;
  condition_grade: string;
  condition_notes: string | null;
  unit_photos: string[];
  asking_price: number;
  cost_basis: number | null;
  acquired_at: string;
  status: UnitStatus;
  reserved_until: string | null;
  sale_channel: string | null;
  sold_price: number | null;
  sold_price_estimated: boolean;
  sold_at: string | null;
}

export interface AdminProductSummary {
  id: string;
  brand: string;
  model: string;
  colorway: string | null;
  category: string;
  slug: string;
  status: ProductStatus;
  featured: boolean;
  hero_images: string[];
  created_at: string;
  counts: { available: number; reserved: number; sold: number; total: number };
  fromPrice: number | null;
  /** Distinct sizes / condition grades among AVAILABLE units (for filtering). */
  availableSizes: string[];
  availableGrades: string[];
  hasDeadstock: boolean;
  hasUsed: boolean;
}

/** Full admin catalog — every product, with unit-status counts. */
export async function getAdminCatalog(): Promise<AdminProductSummary[]> {
  const supabase = await createSupabaseServerClient();

  const [{ data: products, error: pErr }, { data: units, error: uErr }] =
    await Promise.all([
      supabase
        .from("products")
        .select(
          "id, brand, model, colorway, category, slug, status, featured, hero_images, created_at",
        )
        .order("created_at", { ascending: false }),
      supabase.from("units").select("product_id, status, asking_price, size, condition_grade"),
    ]);

  if (pErr) throw new Error(`admin products: ${pErr.message}`);
  if (uErr) throw new Error(`admin units: ${uErr.message}`);

  type U = { status: UnitStatus; asking_price: number; size: string; condition_grade: string };
  const byProduct = new Map<string, U[]>();
  for (const u of units ?? []) {
    const list = byProduct.get(u.product_id) ?? [];
    list.push({
      status: u.status,
      asking_price: u.asking_price,
      size: u.size,
      condition_grade: u.condition_grade,
    });
    byProduct.set(u.product_id, list);
  }

  return (products ?? []).map((p) => {
    const us = byProduct.get(p.id) ?? [];
    const available = us.filter((u) => u.status === "available");
    return {
      ...p,
      counts: {
        available: available.length,
        reserved: us.filter((u) => u.status === "reserved").length,
        sold: us.filter((u) => u.status === "sold").length,
        total: us.length,
      },
      fromPrice: available.length
        ? Math.min(...available.map((u) => u.asking_price))
        : null,
      availableSizes: [...new Set(available.map((u) => u.size))],
      availableGrades: [...new Set(available.map((u) => u.condition_grade))],
      hasDeadstock: available.some((u) => u.condition_grade === "DS"),
      hasUsed: available.some((u) => u.condition_grade !== "DS"),
    };
  });
}

/** A single product with all its units, for the product manager. */
export async function getAdminProduct(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data: product, error } = await supabase
    .from("products")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`admin product: ${error.message}`);
  if (!product) return null;

  // cost_basis / sold_price aren't selectable from units (0013): they come
  // from units_financials, which returns rows only for view_financials staff.
  const [{ data: units, error: uErr }, { data: fin }] = await Promise.all([
    supabase
      .from("units")
      .select(
        "id, size, condition_grade, condition_notes, unit_photos, asking_price, acquired_at, status, reserved_until, sale_channel, sold_price_estimated, sold_at",
      )
      .eq("product_id", id)
      .order("created_at", { ascending: true }),
    supabase.from("units_financials").select("unit_id, cost_basis, sold_price").eq("product_id", id),
  ]);
  if (uErr) throw new Error(`admin product units: ${uErr.message}`);

  const finById = new Map((fin ?? []).map((f) => [f.unit_id, f]));
  const merged: AdminUnit[] = (units ?? []).map((u) => ({
    ...u,
    cost_basis: finById.get(u.id)?.cost_basis ?? null,
    sold_price: finById.get(u.id)?.sold_price ?? null,
  }));
  return { product, units: merged };
}

export interface Analytics {
  revenue: {
    total: number;
    confirmed: number;
    estimated: number;
    online: number;
    inStore: number;
  };
  unitsSold: number;
  byMonth: { month: string; online: number; inStore: number }[];
  margin: { total: number; knownCount: number; soldCount: number } | null;
  sellThrough: { avgDays: number | null; count: number };
  topBrands: { label: string; count: number }[];
  topSizes: { label: string; count: number }[];
  inventory: {
    availableCount: number;
    valueAtAsk: number;
    valueAtCost: number;
    costKnownCount: number;
  };
  demand: { productId: string; label: string; size: string | null; count: number }[];
}

/** Full analytics rollup. Honest about data gaps (missing cost / estimated). */
export async function getAnalytics(): Promise<Analytics> {
  const supabase = await createSupabaseServerClient();

  const [{ data: unitRows }, { data: fin }, { data: waitlist }] = await Promise.all([
    supabase
      .from("units")
      .select(
        "id, size, asking_price, acquired_at, status, sale_channel, sold_price_estimated, sold_at, products(brand)",
      ),
    // Private prices (0013): only returned to view_financials staff.
    supabase.from("units_financials").select("unit_id, cost_basis, sold_price"),
    supabase
      .from("waitlist_entries")
      .select("product_id, size, products(brand, model, colorway)")
      .is("notified_at", null),
  ]);

  type Row = {
    size: string;
    asking_price: number;
    cost_basis: number | null;
    acquired_at: string;
    status: string;
    sale_channel: string | null;
    sold_price: number | null;
    sold_price_estimated: boolean;
    sold_at: string | null;
    products?: { brand: string } | null;
  };
  const finById = new Map((fin ?? []).map((f) => [f.unit_id, f]));
  const rows: Row[] = ((unitRows ?? []) as unknown as (Omit<Row, "cost_basis" | "sold_price"> & { id: string })[]).map(
    (u) => ({
      ...u,
      cost_basis: finById.get(u.id)?.cost_basis ?? null,
      sold_price: finById.get(u.id)?.sold_price ?? null,
    }),
  );
  const sold = rows.filter((u) => u.status === "sold");
  const available = rows.filter((u) => u.status === "available");

  const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
  const price = (u: Row) => Number(u.sold_price ?? 0);

  const online = sold.filter((u) => u.sale_channel === "online");
  const inStore = sold.filter((u) => u.sale_channel === "in_store");
  const estimated = sold.filter((u) => u.sold_price_estimated);

  // Last 6 months, including empty buckets.
  const byMonth: { month: string; online: number; inStore: number }[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = d.toISOString().slice(0, 7);
    const label = d.toLocaleDateString("en-US", { month: "short" });
    const inMonth = sold.filter((u) => u.sold_at?.slice(0, 7) === key);
    byMonth.push({
      month: label,
      online: sum(inMonth.filter((u) => u.sale_channel === "online").map(price)),
      inStore: sum(inMonth.filter((u) => u.sale_channel === "in_store").map(price)),
    });
  }

  const withCost = sold.filter((u) => u.cost_basis != null && u.sold_price != null);
  const margin =
    withCost.length > 0
      ? {
          total: sum(withCost.map((u) => price(u) - Number(u.cost_basis))),
          knownCount: withCost.length,
          soldCount: sold.length,
        }
      : null;

  const sellDays = sold
    .filter((u) => u.sold_at && u.acquired_at)
    .map(
      (u) =>
        (new Date(u.sold_at!).getTime() - new Date(u.acquired_at).getTime()) /
        86400000,
    )
    .filter((d) => d >= 0);
  const sellThrough = {
    avgDays: sellDays.length ? Math.round(sum(sellDays) / sellDays.length) : null,
    count: sellDays.length,
  };

  const topBy = (items: string[]): { label: string; count: number }[] => {
    const m = new Map<string, number>();
    for (const k of items) m.set(k, (m.get(k) ?? 0) + 1);
    return [...m.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  };

  // Waitlist demand board.
  const demandMap = new Map<
    string,
    { productId: string; label: string; size: string | null; count: number }
  >();
  for (const w of (waitlist ?? []) as unknown as {
    product_id: string;
    size: string | null;
    products?: { brand: string; model: string; colorway: string | null } | null;
  }[]) {
    const key = `${w.product_id}|${w.size ?? "any"}`;
    const label = w.products
      ? `${w.products.brand} ${w.products.model}`
      : "Unknown";
    const cur = demandMap.get(key) ?? {
      productId: w.product_id,
      label,
      size: w.size,
      count: 0,
    };
    cur.count++;
    demandMap.set(key, cur);
  }

  return {
    revenue: {
      total: sum(sold.map(price)),
      confirmed: sum(sold.filter((u) => !u.sold_price_estimated).map(price)),
      estimated: sum(estimated.map(price)),
      online: sum(online.map(price)),
      inStore: sum(inStore.map(price)),
    },
    unitsSold: sold.length,
    byMonth,
    margin,
    sellThrough,
    topBrands: topBy(sold.map((u) => u.products?.brand ?? "Unknown")),
    topSizes: topBy(sold.map((u) => u.size)),
    inventory: {
      availableCount: available.length,
      valueAtAsk: sum(available.map((u) => Number(u.asking_price))),
      valueAtCost: sum(
        available.filter((u) => u.cost_basis != null).map((u) => Number(u.cost_basis)),
      ),
      costKnownCount: available.filter((u) => u.cost_basis != null).length,
    },
    demand: [...demandMap.values()].sort((a, b) => b.count - a.count),
  };
}

export interface WaitlistGroup {
  productId: string;
  label: string;
  slug: string;
  open: { size: string | null; email: string; created_at: string }[];
  notified: { size: string | null; email: string; notified_at: string }[];
}

/** Waitlist entries grouped by product (open + notification history). */
export async function getWaitlist(): Promise<WaitlistGroup[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("waitlist_entries")
    .select("email, size, created_at, notified_at, product_id, products(brand, model, colorway, slug)")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`waitlist: ${error.message}`);

  const groups = new Map<string, WaitlistGroup>();
  for (const w of (data ?? []) as unknown as {
    email: string;
    size: string | null;
    created_at: string;
    notified_at: string | null;
    product_id: string;
    products?: { brand: string; model: string; colorway: string | null; slug: string } | null;
  }[]) {
    const g =
      groups.get(w.product_id) ??
      ({
        productId: w.product_id,
        label: w.products ? `${w.products.brand} ${w.products.model}` : "Unknown",
        slug: w.products?.slug ?? "",
        open: [],
        notified: [],
      } satisfies WaitlistGroup);
    if (w.notified_at) {
      g.notified.push({ size: w.size, email: w.email, notified_at: w.notified_at });
    } else {
      g.open.push({ size: w.size, email: w.email, created_at: w.created_at });
    }
    groups.set(w.product_id, g);
  }
  return [...groups.values()].sort((a, b) => b.open.length - a.open.length);
}

export interface AdminOrder {
  id: string;
  created_at: string;
  customer_email: string | null;
  amount: number | null;
  currency: string;
  payment_status: string | null;
  stripe_session_id: string | null;
  shipping: unknown;
  customer_name: string | null;
  customer_phone: string | null;
  fulfillment_status: FulfillmentStatus;
  carrier: string | null;
  tracking_number: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  item: { brand: string; model: string; colorway: string | null; size: string; slug: string } | null;
  fulfillment_method: FulfillmentMethod;
  shipping_service: {
    carrier?: string;
    service?: string;
    speed?: string;
    days?: number | null;
    amount?: number;
    signature?: boolean;
  } | null;
  address_changed: boolean;
  ready_at: string | null;
  picked_up_at: string | null;
  evidence: OrderEvidence;
}

/** Dispute evidence + dispute state for one order (0014). */
export interface OrderEvidence {
  billingAddress: unknown;
  clientIp: string | null;
  userAgent: string | null;
  termsAcceptedAt: string | null;
  threeDSecure: { result?: string | null; version?: string | null } | null;
  card: { brand?: string | null; last4?: string | null; wallet?: string | null } | null;
  itemSnapshot: { photos?: string[]; condition_grade?: string; condition_notes?: string | null } | null;
  taxAmount: number | null;
  shippingAmount: number | null;
  pickupCheck: { idName: string | null; matches: boolean | null; note: string | null; at: string | null } | null;
  dispute: {
    status: string;
    reason: string | null;
    amount: number | null;
    dueBy: string | null;
  } | null;
}

/** Online orders, newest first, with the purchased item joined in. */
export async function getAdminOrders(): Promise<AdminOrder[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("orders")
    // Disambiguate: orders<->units has two FKs (orders.unit_id and
    // units.order_id). Hint the one we want (orders.unit_id -> units.id).
    .select(
      "id, created_at, customer_email, amount, currency, payment_status, stripe_session_id, shipping, customer_name, customer_phone, fulfillment_status, carrier, tracking_number, shipped_at, delivered_at, billing_address, client_ip, user_agent, terms_accepted_at, three_d_secure, card, item_snapshot, tax_amount, shipping_amount, dispute_status, dispute_reason, dispute_amount, dispute_due_by, fulfillment_method, shipping_service, address_changed, ready_at, picked_up_at, pickup_id_name, pickup_id_matches, pickup_note, units!orders_unit_fk(size, products(brand, model, colorway, slug))",
    )
    .order("created_at", { ascending: false });
  if (error) throw new Error(`admin orders: ${error.message}`);

  return (data ?? []).map((o) => {
    const unit = (o as { units?: unknown }).units as
      | { size: string; products?: { brand: string; model: string; colorway: string | null; slug: string } }
      | null;
    const p = unit?.products;
    return {
      id: o.id,
      created_at: o.created_at,
      customer_email: o.customer_email,
      amount: o.amount,
      currency: o.currency,
      payment_status: o.payment_status,
      stripe_session_id: o.stripe_session_id,
      shipping: o.shipping,
      customer_name: o.customer_name,
      customer_phone: o.customer_phone,
      fulfillment_status: o.fulfillment_status,
      carrier: o.carrier,
      tracking_number: o.tracking_number,
      shipped_at: o.shipped_at,
      delivered_at: o.delivered_at,
      item: p
        ? { brand: p.brand, model: p.model, colorway: p.colorway, size: unit!.size, slug: p.slug }
        : null,
      fulfillment_method: o.fulfillment_method,
      shipping_service: o.shipping_service as AdminOrder["shipping_service"],
      address_changed: o.address_changed,
      ready_at: o.ready_at,
      picked_up_at: o.picked_up_at,
      evidence: {
        billingAddress: o.billing_address,
        clientIp: o.client_ip,
        userAgent: o.user_agent,
        termsAcceptedAt: o.terms_accepted_at,
        threeDSecure: o.three_d_secure as OrderEvidence["threeDSecure"],
        card: o.card as OrderEvidence["card"],
        itemSnapshot: o.item_snapshot as OrderEvidence["itemSnapshot"],
        taxAmount: o.tax_amount,
        shippingAmount: o.shipping_amount,
        pickupCheck:
          o.fulfillment_method === "pickup" && o.pickup_id_name
            ? { idName: o.pickup_id_name, matches: o.pickup_id_matches, note: o.pickup_note, at: o.picked_up_at }
            : null,
        dispute: o.dispute_status
          ? {
              status: o.dispute_status,
              reason: o.dispute_reason,
              amount: o.dispute_amount,
              dueBy: o.dispute_due_by,
            }
          : null,
      },
    };
  });
}

export interface AdminRelease {
  id: string;
  brand: string;
  model: string;
  colorway: string | null;
  image_url: string | null;
  price: number;
  sizes: string[];
  status: string;
  release_date: string | null;
  slug: string;
  preorderCount: number;
}

export async function getAdminReleases(): Promise<AdminRelease[]> {
  const supabase = await createSupabaseServerClient();
  const [{ data: releases }, { data: pre }] = await Promise.all([
    supabase.from("releases").select("*").order("created_at", { ascending: false }),
    supabase.from("preorders").select("release_id"),
  ]);
  const counts = new Map<string, number>();
  for (const p of pre ?? []) {
    if (p.release_id) counts.set(p.release_id, (counts.get(p.release_id) ?? 0) + 1);
  }
  return (releases ?? []).map((r) => ({
    id: r.id,
    brand: r.brand,
    model: r.model,
    colorway: r.colorway,
    image_url: r.image_url,
    price: r.price,
    sizes: r.sizes,
    status: r.status,
    release_date: r.release_date,
    slug: r.slug,
    preorderCount: counts.get(r.id) ?? 0,
  }));
}

export interface ReleasePreorder {
  id: string;
  createdAt: string;
  size: string | null;
  amount: number | null;
  status: string;
  customerEmail: string | null;
  phone: string | null;
}

export async function getReleasePreorders(releaseId: string): Promise<ReleasePreorder[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("preorders")
    .select("id, created_at, size, amount, status, customer_email, phone")
    .eq("release_id", releaseId)
    .order("created_at", { ascending: false });
  return (data ?? []).map((p) => ({
    id: p.id,
    createdAt: p.created_at,
    size: p.size,
    amount: p.amount,
    status: p.status,
    customerEmail: p.customer_email,
    phone: p.phone,
  }));
}

export interface AdminDeal {
  id: string;
  title: string;
  brand: string | null;
  size: string | null;
  price: number;
  original_price: number | null;
  image_url: string | null;
  note: string | null;
  active: boolean;
  sold: boolean;
  created_at: string;
}

export async function getAdminDeals(): Promise<AdminDeal[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("deals").select("*").order("created_at", { ascending: false });
  return (data ?? []) as AdminDeal[];
}

export interface EmailList {
  id: string;
  name: string;
  members: { id: string; email: string }[];
}
export interface EmailCampaignRow {
  id: string;
  subject: string;
  audience: string;
  recipientCount: number;
  sentCount: number;
  status: string;
  sentAt: string | null;
}
export interface EmailAdminData {
  lists: EmailList[];
  campaigns: EmailCampaignRow[];
  subscriberCount: number;
  customerCount: number;
  /** Addresses that opted out — skipped by every campaign. */
  suppressionCount: number;
}

export async function getEmailAdminData(): Promise<EmailAdminData> {
  const supabase = await createSupabaseServerClient();
  const [lists, members, campaigns, subs, customers, suppressions] = await Promise.all([
    supabase.from("email_lists").select("id, name").order("created_at", { ascending: true }),
    supabase.from("email_list_members").select("id, list_id, email"),
    supabase.from("email_campaigns").select("*").order("created_at", { ascending: false }).limit(50),
    supabase.from("drop_subscribers").select("id", { count: "exact", head: true }),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "customer"),
    supabase.from("email_suppressions").select("email", { count: "exact", head: true }),
  ]);

  const byList = new Map<string, { id: string; email: string }[]>();
  for (const m of members.data ?? []) {
    const arr = byList.get(m.list_id) ?? [];
    arr.push({ id: m.id, email: m.email });
    byList.set(m.list_id, arr);
  }

  return {
    lists: (lists.data ?? []).map((l) => ({ id: l.id, name: l.name, members: byList.get(l.id) ?? [] })),
    campaigns: (campaigns.data ?? []).map((c) => ({
      id: c.id,
      subject: c.subject,
      audience: c.audience,
      recipientCount: c.recipient_count,
      sentCount: c.sent_count,
      status: c.status,
      sentAt: c.sent_at,
    })),
    subscriberCount: subs.count ?? 0,
    customerCount: customers.count ?? 0,
    suppressionCount: suppressions.count ?? 0,
  };
}

export interface StaffMember {
  id: string;
  email: string | null;
  fullName: string | null;
  role: "owner" | "staff" | "customer";
  permissions: Record<string, boolean>;
  createdAt: string;
}

/** All staff/owner accounts, for the owner's Team page. */
export async function getStaff(): Promise<StaffMember[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, permissions, created_at")
    .in("role", ["owner", "staff"])
    .order("created_at", { ascending: true });
  if (error) throw new Error(`staff: ${error.message}`);
  return (data ?? []).map((p) => ({
    id: p.id,
    email: p.email,
    fullName: p.full_name,
    role: p.role,
    permissions: (p.permissions ?? {}) as Record<string, boolean>,
    createdAt: p.created_at,
  }));
}

/** Distinct brands + models for autocomplete in the add-product flow. */
export async function getBrandModelSuggestions(): Promise<{
  brands: string[];
  models: string[];
}> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("products").select("brand, model");
  const brands = new Set<string>();
  const models = new Set<string>();
  for (const r of data ?? []) {
    if (r.brand) brands.add(r.brand);
    if (r.model) models.add(r.model);
  }
  return {
    brands: [...brands].sort(),
    models: [...models].sort(),
  };
}

// ---------------------------------------------------------------------------
// Inquiries inbox (sell/trade offers + contact messages)
// ---------------------------------------------------------------------------
export interface AdminInquiry {
  id: string;
  created_at: string;
  type: "sell" | "trade" | "contact";
  name: string;
  email: string;
  phone: string | null;
  item: string | null;
  asking_price: number | null;
  message: string | null;
  handled: boolean;
  /** Seller photos with short-lived signed URLs (private bucket). */
  photos: { path: string; url: string | null }[];
}

/**
 * Newest first. Capped so a spam burst can't make the page unusable. Seller
 * photos live in a PRIVATE bucket, so each gets a 1-hour signed URL here
 * (service role; the Inbox page is gated by manage_inquiries).
 */
export async function getAdminInquiries(): Promise<AdminInquiry[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("inquiries")
    .select("id, created_at, type, name, email, phone, item, asking_price, message, handled, photos")
    .order("created_at", { ascending: false })
    .limit(500);
  const rows = data ?? [];

  const allPaths = rows.flatMap((r) => r.photos ?? []);
  const urlByPath = new Map<string, string>();
  if (allPaths.length) {
    const { data: signed } = await createSupabaseAdminClient()
      .storage.from(INQUIRY_PHOTOS_BUCKET)
      .createSignedUrls(allPaths, 3600);
    for (const s of signed ?? []) {
      if (s.path && s.signedUrl) urlByPath.set(s.path, s.signedUrl);
    }
  }

  return rows.map((r) => ({
    ...r,
    photos: (r.photos ?? []).map((path) => ({ path, url: urlByPath.get(path) ?? null })),
  })) as AdminInquiry[];
}

/** Open (unhandled) inquiry count, for the nav badge. 0 on any error. */
export async function getOpenInquiryCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count } = await supabase
    .from("inquiries")
    .select("id", { count: "exact", head: true })
    .eq("handled", false);
  return count ?? 0;
}

/** Paid online orders still waiting to ship, for the nav badge. 0 on error. */
export async function getToShipCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("payment_status", "paid")
    .eq("fulfillment_status", "unfulfilled");
  return count ?? 0;
}
