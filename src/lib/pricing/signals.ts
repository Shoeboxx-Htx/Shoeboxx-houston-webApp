import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isUsedGrade, type ConditionGrade } from "@/lib/constants";
import { normalizeSize } from "@/lib/sizes";
import type { PricingSignals, Sale } from "@/lib/pricing/rules";

const DAY = 86_400_000;

type SoldUnit = {
  product_id: string;
  size: string;
  condition_grade: ConditionGrade;
  sold_price: number | null;
  asking_price: number;
  sold_at: string | null;
  acquired_at: string | null;
  created_at: string;
};

function toSale(u: SoldUnit): Sale | null {
  // Staff-only use: the real sold price (falls back to the asking price).
  const price = Number(u.sold_price ?? u.asking_price);
  if (!u.sold_at || !Number.isFinite(price) || price <= 0) return null;
  const listed = new Date(u.acquired_at ?? u.created_at).getTime();
  const days = Math.round((new Date(u.sold_at).getTime() - listed) / DAY);
  return {
    price,
    size: u.size,
    used: isUsedGrade(u.condition_grade),
    daysToSell: Number.isFinite(days) && days >= 0 ? days : null,
    soldAt: u.sold_at,
  };
}

/**
 * Everything the pricing tools know about a style + size + condition.
 * Service role (reads sold prices and cost): call only after a
 * view_financials check, and never send the result to a non-staff client.
 */
export async function gatherSignals(opts: {
  productId: string | null;
  brand: string;
  model: string;
  colorway?: string | null;
  category: string;
  size: string | null;
  grade: ConditionGrade | null;
  retailPrice: number | null;
  marketComp: number | null;
  costBasis: number | null;
  currentPrice: number | null;
  excludeUnitId?: string;
}): Promise<PricingSignals> {
  const admin = createSupabaseAdminClient();
  const yearAgo = new Date(Date.now() - 365 * DAY).toISOString();
  const cols = "product_id, size, condition_grade, sold_price, asking_price, sold_at, acquired_at, created_at";

  // Same brand + category products (for brand-level sell-through).
  const { data: brandProducts } = await admin
    .from("products")
    .select("id")
    .ilike("brand", opts.brand)
    .eq("category", opts.category as "sneakers" | "apparel" | "accessories")
    .limit(500);
  const brandIds = (brandProducts ?? []).map((p) => p.id);

  const [styleSold, brandSold, waiting, swipes, views, sameSize] = await Promise.all([
    opts.productId
      ? admin.from("units").select(cols).eq("product_id", opts.productId).eq("status", "sold").order("sold_at", { ascending: false }).limit(50)
      : Promise.resolve({ data: [] as SoldUnit[] }),
    brandIds.length
      ? admin.from("units").select(cols).in("product_id", brandIds).eq("status", "sold").gte("sold_at", yearAgo).limit(500)
      : Promise.resolve({ data: [] as SoldUnit[] }),
    opts.productId
      ? admin.from("waitlist_entries").select("size, max_price").eq("product_id", opts.productId).eq("status", "open").limit(500)
      : Promise.resolve({ data: [] as { size: string | null; max_price: number | null }[] }),
    opts.productId
      ? admin
          .from("swipes")
          .select("shown_price, action, condition")
          .eq("product_id", opts.productId)
          .gte("created_at", new Date(Date.now() - 120 * DAY).toISOString())
          .limit(2000)
      : Promise.resolve({ data: [] as { shown_price: number | null; action: string; condition: string }[] }),
    opts.productId
      ? admin
          .from("customer_events")
          .select("id", { count: "exact", head: true })
          .eq("product_id", opts.productId)
          .eq("type", "product_view")
          .gte("created_at", new Date(Date.now() - 14 * DAY).toISOString())
      : Promise.resolve({ count: 0 }),
    opts.productId && opts.size
      ? admin.from("units").select("id, size").eq("product_id", opts.productId).eq("status", "available").limit(100)
      : Promise.resolve({ data: [] as { id: string; size: string }[] }),
  ]);

  const used = opts.grade ? isUsedGrade(opts.grade) : false;
  const sizeKey = opts.size ? normalizeSize(opts.size) : null;
  const sameStyleIds = new Set(opts.productId ? [opts.productId] : []);
  const styleSales = ((styleSold.data ?? []) as SoldUnit[]).map(toSale).filter((s): s is Sale => !!s);
  const brandSales = ((brandSold.data ?? []) as SoldUnit[])
    .filter((u) => !sameStyleIds.has(u.product_id))
    .map(toSale)
    .filter((s): s is Sale => !!s);
  const waits = waiting.data ?? [];
  const sizeWaits = sizeKey ? waits.filter((w) => w.size && normalizeSize(w.size) === sizeKey) : [];

  return {
    title: [opts.brand, opts.model, opts.colorway ? `"${opts.colorway}"` : null].filter(Boolean).join(" "),
    brand: opts.brand,
    category: opts.category,
    size: opts.size,
    used,
    grade: opts.grade,
    retailPrice: opts.retailPrice,
    marketComp: opts.marketComp,
    costBasis: opts.costBasis,
    currentPrice: opts.currentPrice,
    styleSales,
    brandSales,
    waitingStyle: waits.length,
    waitingSize: sizeWaits.length,
    waitingMaxPrices: (sizeWaits.length ? sizeWaits : waits)
      .map((w) => Number(w.max_price))
      .filter((n) => Number.isFinite(n) && n > 0),
    swipes: (swipes.data ?? [])
      .filter((s) => s.shown_price != null && s.condition === (used ? "used" : "new"))
      .map((s) => ({ price: Number(s.shown_price), liked: s.action !== "pass" })),
    views14d: ("count" in views ? views.count : 0) ?? 0,
    sameSizeInStock: sizeKey
      ? ((sameSize.data ?? []) as { id: string; size: string }[]).filter(
          (u) => u.id !== opts.excludeUnitId && normalizeSize(u.size) === sizeKey,
        ).length
      : 0,
  };
}

/** A compact, model-friendly summary of the signals (no customer data). */
export function signalsForPrompt(sig: PricingSignals) {
  const recent = (xs: Sale[], n: number) =>
    xs.slice(0, n).map((s) => ({
      price: Math.round(s.price),
      size: s.size,
      condition: s.used ? "used" : "new",
      days_to_sell: s.daysToSell,
      sold: s.soldAt.slice(0, 10),
    }));
  return {
    item: { title: sig.title, category: sig.category, size: sig.size, condition: sig.grade, used: sig.used },
    prices: {
      current_asking: sig.currentPrice,
      retail: sig.retailPrice,
      market_comp: sig.marketComp,
      cost: sig.costBasis,
    },
    store_sales_same_style: recent(sig.styleSales, 15),
    store_sales_same_brand_recent: recent(sig.brandSales, 25),
    demand: {
      hunt_list_waiting_style: sig.waitingStyle,
      hunt_list_waiting_this_size: sig.waitingSize,
      hunt_list_max_prices: sig.waitingMaxPrices.slice(0, 20),
      swipe_answers: sig.swipes.length,
      swipe_yes_rate: sig.swipes.length ? Number((sig.swipes.filter((s) => s.liked).length / sig.swipes.length).toFixed(2)) : null,
      views_last_14_days: sig.views14d,
      same_size_in_stock: sig.sameSizeInStock,
    },
  };
}
