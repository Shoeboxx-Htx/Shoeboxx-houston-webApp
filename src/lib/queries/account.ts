import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { FulfillmentStatus } from "@/lib/constants";

export interface MyOrder {
  id: string;
  createdAt: string;
  amount: number | null;
  paymentStatus: string | null;
  fulfillmentStatus: FulfillmentStatus;
  fulfillmentMethod: "ship" | "pickup";
  carrier: string | null;
  trackingNumber: string | null;
  shippedAt: string | null;
  item: { brand: string; model: string; colorway: string | null; size: string; slug: string } | null;
}

/** The signed-in customer's online orders (RLS restricts to their own). */
export async function getMyOrders(): Promise<MyOrder[]> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("orders")
    .select(
      "id, created_at, amount, payment_status, fulfillment_status, fulfillment_method, carrier, tracking_number, shipped_at, units!orders_unit_fk(size, products(brand, model, colorway, slug))",
    )
    .eq("customer_id", user.id)
    .order("created_at", { ascending: false });

  return (data ?? []).map((o) => {
    const unit = (o as { units?: unknown }).units as
      | { size: string; products?: { brand: string; model: string; colorway: string | null; slug: string } }
      | null;
    const p = unit?.products;
    return {
      id: o.id,
      createdAt: o.created_at,
      amount: o.amount,
      paymentStatus: o.payment_status,
      fulfillmentStatus: o.fulfillment_status,
      fulfillmentMethod: o.fulfillment_method,
      carrier: o.carrier,
      trackingNumber: o.tracking_number,
      shippedAt: o.shipped_at,
      item: p
        ? { brand: p.brand, model: p.model, colorway: p.colorway, size: unit!.size, slug: p.slug }
        : null,
    };
  });
}

export interface MyPreorder {
  id: string;
  createdAt: string;
  size: string | null;
  amount: number | null;
  status: string;
  release: { brand: string; model: string; colorway: string | null } | null;
}

/** The signed-in customer's pre-orders. */
export async function getMyPreorders(): Promise<MyPreorder[]> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("preorders")
    .select("id, created_at, size, amount, status, releases(brand, model, colorway)")
    .eq("customer_id", user.id)
    .order("created_at", { ascending: false });

  return (data ?? []).map((p) => {
    const r = (p as { releases?: unknown }).releases as
      | { brand: string; model: string; colorway: string | null }
      | null;
    return {
      id: p.id,
      createdAt: p.created_at,
      size: p.size,
      amount: p.amount,
      status: p.status,
      release: r ?? null,
    };
  });
}

export interface MyCustomer {
  id: string;
  fullName: string | null;
  phone: string | null;
  shoeSizes: string[];
  apparelSizes: string[];
  emailOptIn: boolean;
  smsOptIn: boolean;
  personalize: boolean;
  alertNewInSize: boolean;
  alertPriceDrops: boolean;
  sendHour: number | null;
}

/** The signed-in customer's own profile row (RLS: customers_self_read). */
export async function getMyCustomer(): Promise<MyCustomer | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("customers")
    .select("id, full_name, phone, shoe_sizes, apparel_sizes, email_opt_in, sms_opt_in, personalize, alert_new_in_size, alert_price_drops, preferred_send_hour")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    fullName: data.full_name,
    phone: data.phone,
    shoeSizes: data.shoe_sizes ?? [],
    apparelSizes: data.apparel_sizes ?? [],
    emailOptIn: data.email_opt_in,
    smsOptIn: data.sms_opt_in,
    personalize: data.personalize,
    alertNewInSize: data.alert_new_in_size,
    alertPriceDrops: data.alert_price_drops,
    sendHour: data.preferred_send_hour,
  };
}

export interface MyHunt {
  id: string;
  title: string;
  slug: string | null;
  size: string | null;
  conditionPref: "any" | "new" | "used";
  maxPrice: number | null;
  expiresAt: string | null;
  lastOfferedAt: string | null;
}

/** The signed-in customer's open Hunt List entries (RLS: waitlist_self_read). */
export async function getMyHunts(): Promise<MyHunt[]> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const { data } = await supabase
    .from("waitlist_entries")
    .select("id, product_id, query, size, condition_pref, max_price, expires_at, last_offered_at")
    .eq("status", "open")
    .order("created_at", { ascending: false });
  const rows = data ?? [];
  const ids = [...new Set(rows.map((r) => r.product_id).filter((x): x is string => !!x))];
  const { data: products } = ids.length
    ? await supabase.from("products_public").select("id, brand, model, colorway, slug").in("id", ids)
    : { data: [] as { id: string; brand: string; model: string; colorway: string | null; slug: string }[] };
  const byId = new Map((products ?? []).map((p) => [p.id, p]));
  return rows.map((r) => {
    const p = r.product_id ? byId.get(r.product_id) : undefined;
    return {
      id: r.id,
      title: p ? `${p.brand} ${p.model}${p.colorway ? ` "${p.colorway}"` : ""}` : r.query ? `“${r.query}”` : "Pair",
      slug: p?.slug ?? null,
      size: r.size,
      conditionPref: r.condition_pref,
      maxPrice: r.max_price != null ? Number(r.max_price) : null,
      expiresAt: r.expires_at,
      lastOfferedAt: r.last_offered_at,
    };
  });
}
