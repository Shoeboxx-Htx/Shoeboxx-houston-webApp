import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CustomerSummaryRow, Json } from "@/lib/types/database";
import { segmentsFor, type Segment } from "@/lib/customers/segments";
import { tasteProfile, type Signal, type TasteProfile } from "@/lib/customers/affinity";
import { isUsedGrade, type ConditionGrade } from "@/lib/constants";
import { loadInStock, loadShopperTaste } from "@/lib/taste/load";
import { playbook, type NearMiss, type Playbook } from "@/lib/taste/playbook";
import { rankPicks } from "@/lib/taste/picks";
import { chip } from "@/lib/taste/phrases";

/** Staff reads go through RLS (manage_customers) with the caller's session. */

export interface CustomerListItem extends CustomerSummaryRow {
  segments: Segment[];
}

function digits(s: string): string {
  return s.replace(/\D/g, "");
}

/**
 * Customers for the admin list / register lookup. `q` matches email, name or
 * phone (any formatting). Newest activity first.
 */
export async function listCustomers(opts: { q?: string; segment?: Segment } = {}): Promise<CustomerListItem[]> {
  const supabase = await createSupabaseServerClient();
  let query = supabase.from("customer_summary").select("*").limit(500);

  const q = opts.q?.trim();
  if (q) {
    const d = digits(q);
    const safe = q.replace(/[%,()*]/g, " ").trim();
    const ors = [`email.ilike.%${safe}%`, `full_name.ilike.%${safe}%`];
    if (d.length >= 4) ors.push(`phone.like.%${d.slice(-10)}%`);
    query = query.or(ors.join(","));
  }
  const { data, error } = await query;
  if (error) throw new Error(`customers: ${error.message}`);

  const hunts = await openHuntCounts((data ?? []).map((c) => c.id));
  const now = new Date();
  const items = (data ?? []).map((c) => {
    const row = { ...c, spend: Number(c.spend) };
    return { ...row, segments: segmentsFor({ ...row, open_hunts: hunts.get(c.id) ?? 0 }, now) };
  });
  const filtered = opts.segment ? items.filter((c) => c.segments.includes(opts.segment!)) : items;
  return filtered.sort(
    (a, b) =>
      +new Date(b.last_seen_at ?? b.last_purchase_at ?? b.created_at) -
      +new Date(a.last_seen_at ?? a.last_purchase_at ?? a.created_at),
  );
}

/** Open Hunt List entries per customer (0 when the Hunt List isn't set up). */
async function openHuntCounts(ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (ids.length === 0) return out;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("waitlist_entries")
    .select("customer_id")
    .in("customer_id", ids.slice(0, 500))
    .eq("status", "open");
  for (const r of data ?? []) {
    if (r.customer_id) out.set(r.customer_id, (out.get(r.customer_id) ?? 0) + 1);
  }
  return out;
}

export interface ProfilePurchase {
  unitId: string;
  title: string;
  slug: string | null;
  size: string;
  grade: ConditionGrade;
  listPrice: number;
  soldAt: string | null;
  channel: string | null;
}

export interface ProfileEvent {
  id: number;
  at: string;
  type: string;
  label: string;
  size: string | null;
  query: string | null;
}

export interface ProfileHunt {
  id: string;
  label: string;
  slug: string | null;
  size: string | null;
  conditionPref: string;
  maxPrice: number | null;
  status: string;
  source: string;
  createdAt: string;
  expiresAt: string | null;
}

export interface ProfileSwipeStats {
  total: number;
  likes: number;
  hunts: number;
  passes: number;
  slowPasses: number;
}

export interface DeepTastePick {
  productId: string;
  slug: string;
  title: string;
  image: string | null;
  size: string;
  grade: ConditionGrade;
  price: number;
  match: number;
  why: string[];
}

/** Staff-only taste read: why they buy, how to sell to them, what to pitch. */
export interface DeepTaste {
  playbook: Playbook;
  pitchNow: DeepTastePick[];
  nearMisses: (NearMiss & { title: string; slug: string | null })[];
  observations: number;
}

export interface CustomerProfile {
  summary: CustomerListItem;
  taste: TasteProfile;
  deep: DeepTaste | null;
  purchases: ProfilePurchase[];
  events: ProfileEvent[];
  hunts: ProfileHunt[];
  swipes: ProfileSwipeStats;
  notes: { id: string; at: string; body: string }[];
  consents: { at: string; channel: string; granted: boolean; actor: string }[];
}

type ProductLite = { id: string; brand: string; model: string; colorway: string | null; slug: string };

async function productsById(ids: string[]): Promise<Map<string, ProductLite>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map<string, ProductLite>();
  if (unique.length === 0) return map;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("products")
    .select("id, brand, model, colorway, slug")
    .in("id", unique.slice(0, 1000));
  for (const p of data ?? []) map.set(p.id, p);
  return map;
}

const EVENT_LABELS: Record<string, string> = {
  product_view: "Viewed",
  size_select: "Picked a size on",
  search: "Searched",
  search_no_results: "Searched (nothing in stock)",
  hunt_join: "Joined the Hunt List for",
  swipe: "Swiped",
  checkout_start: "Started checkout for",
  purchase: "Bought",
  signup: "Created an account",
  profile_update: "Updated their profile",
};

export async function getCustomerProfile(id: string): Promise<CustomerProfile | null> {
  const supabase = await createSupabaseServerClient();
  const { data: s } = await supabase.from("customer_summary").select("*").eq("id", id).maybeSingle();
  if (!s) return null;

  const [unitsRes, eventsRes, notesRes, consentsRes, huntsRes, swipesRes] = await Promise.all([
    supabase
      .from("units")
      .select("id, product_id, size, condition_grade, asking_price, sold_at, sale_channel")
      .eq("buyer_id", id)
      .eq("status", "sold")
      .order("sold_at", { ascending: false })
      .limit(200),
    supabase
      .from("customer_events")
      .select("id, created_at, type, product_id, size, brand, query, props")
      .eq("customer_id", id)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("customer_notes")
      .select("id, created_at, body")
      .eq("customer_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("customer_consents")
      .select("created_at, channel, granted, actor")
      .eq("customer_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("waitlist_entries")
      .select("id, product_id, query, size, condition_pref, max_price, status, source, created_at, expires_at")
      .eq("customer_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("swipes")
      .select("product_id, action, shown_price, condition, dwell_ms, created_at")
      .eq("customer_id", id)
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);

  const units = unitsRes.data ?? [];
  const events = eventsRes.data ?? [];
  const hunts = huntsRes.data ?? [];
  const swipes = swipesRes.data ?? [];
  const products = await productsById([
    ...units.map((u) => u.product_id),
    ...events.map((e) => e.product_id ?? ""),
    ...hunts.map((h) => h.product_id ?? ""),
    ...swipes.map((w) => w.product_id),
  ]);
  const titleOf = (pid: string | null | undefined) => {
    const p = pid ? products.get(pid) : undefined;
    return p ? `${p.brand} ${p.model}${p.colorway ? ` "${p.colorway}"` : ""}` : null;
  };

  // ---- Taste signals ----
  const signals: Signal[] = [];
  const kindOf: Record<string, Signal["kind"] | undefined> = {
    product_view: "view",
    size_select: "size_select",
    checkout_start: "checkout_start",
    hunt_join: "hunt_join",
  };
  for (const e of events) {
    const kind = kindOf[e.type];
    if (!kind) continue;
    const p = e.product_id ? products.get(e.product_id) : undefined;
    signals.push({ kind, brand: p?.brand ?? e.brand, model: p?.model ?? null, at: e.created_at });
  }
  for (const u of units) {
    const p = products.get(u.product_id);
    signals.push({
      kind: "purchase",
      brand: p?.brand,
      model: p?.model,
      price: Number(u.asking_price),
      condition: isUsedGrade(u.condition_grade) ? "used" : "new",
      at: u.sold_at ?? undefined,
    });
  }
  for (const w of swipes) {
    const p = products.get(w.product_id);
    signals.push({
      kind: w.action === "like" ? "swipe_like" : w.action === "hunt" ? "swipe_hunt" : "swipe_pass",
      brand: p?.brand,
      model: p?.model,
      price: w.shown_price != null ? Number(w.shown_price) : null,
      condition: w.condition === "used" ? "used" : "new",
      at: w.created_at,
    });
  }

  const openHunts = hunts.filter((h) => h.status === "open").length;
  const row = { ...s, spend: Number(s.spend) };

  return {
    summary: { ...row, segments: segmentsFor({ ...row, open_hunts: openHunts }) },
    taste: tasteProfile(signals),
    deep: await deepTaste(supabase, id, s.shoe_sizes, s.apparel_sizes),
    purchases: units.map((u) => {
      const p = products.get(u.product_id);
      return {
        unitId: u.id,
        title: titleOf(u.product_id) ?? "Item",
        slug: p?.slug ?? null,
        size: u.size,
        grade: u.condition_grade,
        listPrice: Number(u.asking_price),
        soldAt: u.sold_at,
        channel: u.sale_channel,
      };
    }),
    events: events.slice(0, 60).map((e) => ({
      id: e.id,
      at: e.created_at,
      type: e.type,
      label: `${EVENT_LABELS[e.type] ?? e.type}${
        e.type === "search" || e.type === "search_no_results"
          ? ` “${e.query ?? ""}”`
          : titleOf(e.product_id)
            ? ` ${titleOf(e.product_id)}`
            : swipeLabel(e.props)
      }`,
      size: e.size,
      query: e.query,
    })),
    hunts: hunts.map((h) => ({
      id: h.id,
      label: titleOf(h.product_id) ?? (h.query ? `“${h.query}”` : "Pair"),
      slug: h.product_id ? (products.get(h.product_id)?.slug ?? null) : null,
      size: h.size,
      conditionPref: h.condition_pref,
      maxPrice: h.max_price != null ? Number(h.max_price) : null,
      status: h.status,
      source: h.source,
      createdAt: h.created_at,
      expiresAt: h.expires_at,
    })),
    swipes: {
      total: swipes.length,
      likes: swipes.filter((w) => w.action === "like").length,
      hunts: swipes.filter((w) => w.action === "hunt").length,
      passes: swipes.filter((w) => w.action === "pass").length,
      slowPasses: swipes.filter((w) => w.action === "pass" && (w.dwell_ms ?? 0) >= 2500).length,
    },
    notes: (notesRes.data ?? []).map((n) => ({ id: n.id, at: n.created_at, body: n.body })),
    consents: (consentsRes.data ?? []).map((c) => ({
      at: c.created_at,
      channel: c.channel,
      granted: c.granted,
      actor: c.actor,
    })),
  };
}

function swipeLabel(props: Json): string {
  if (props && typeof props === "object" && !Array.isArray(props) && typeof props.action === "string") {
    return ` (${props.action})`;
  }
  return "";
}

async function deepTaste(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  customerId: string,
  shoeSizes: string[],
  apparelSizes: string[],
): Promise<DeepTaste | null> {
  const [taste, stock] = await Promise.all([loadShopperTaste(supabase, { customerId }), loadInStock(supabase)]);
  if (!taste || taste.model.n === 0) return null;
  const book = playbook(taste.model, taste.obs);
  const title = (pid: string) => {
    const p = taste.products.get(pid) ?? stock.products.get(pid);
    return p ? `${p.brand} ${p.model}${p.colorway ? ` "${p.colorway}"` : ""}` : "Item";
  };
  const pitchNow = rankPicks({
    model: taste.model,
    products: stock.products,
    units: stock.units,
    shoeSizes,
    apparelSizes,
    exclude: taste.purchasedIds,
    limit: 6,
  }).map((p) => ({
    productId: p.productId,
    slug: p.slug,
    title: title(p.productId),
    image: p.image,
    size: p.size,
    grade: p.grade,
    price: p.price,
    match: p.match,
    why: p.reasons.map(chip),
  }));
  return {
    playbook: book,
    pitchNow,
    nearMisses: book.nearMisses.map((n) => ({
      ...n,
      title: title(n.productId),
      slug: taste.products.get(n.productId)?.slug ?? null,
    })),
    observations: taste.model.n,
  };
}
