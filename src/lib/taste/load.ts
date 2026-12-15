import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import { fitTaste, type TasteModel, type TasteObservation } from "@/lib/taste/model";
import {
  BASE_PRODUCT_COLUMNS,
  TASTE_PRODUCT_COLUMNS,
  buildObservations,
  toTasteProduct,
  type RawEvent,
  type RawPurchase,
  type RawSwipe,
  type TasteProduct,
} from "@/lib/taste/observations";
import type { StockUnit } from "@/lib/taste/picks";

type Client = SupabaseClient<Database>;

export interface Who {
  customerId?: string | null;
  anonId?: string | null;
}

export interface ShopperTasteData {
  obs: TasteObservation[];
  model: TasteModel;
  products: Map<string, TasteProduct>;
  purchasedIds: Set<string>;
}

/**
 * One shopper's history -> taste model. `client` is the staff session
 * (admin profile, RLS manage_customers) or the service-role client (the
 * shopper's own results). Reads that shopper's rows only.
 */
export async function loadShopperTaste(client: Client, who: Who, opts: { days?: number } = {}): Promise<ShopperTasteData | null> {
  if (!who.customerId && !who.anonId) return null;
  const since = new Date(Date.now() - (opts.days ?? 365) * 86_400_000).toISOString();

  let swipesQ = client
    .from("swipes")
    .select("product_id, action, shown_price, condition, dwell_ms, created_at")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1500);
  let eventsQ = client
    .from("customer_events")
    .select("type, product_id, created_at")
    .in("type", ["product_view", "size_select", "checkout_start", "hunt_join"])
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(800);
  swipesQ = who.customerId ? swipesQ.eq("customer_id", who.customerId) : swipesQ.eq("anon_id", who.anonId!).is("customer_id", null);
  eventsQ = who.customerId ? eventsQ.eq("customer_id", who.customerId) : eventsQ.eq("anon_id", who.anonId!).is("customer_id", null);

  const [swipesRes, eventsRes, unitsRes] = await Promise.all([
    swipesQ,
    eventsQ,
    who.customerId
      ? client
          .from("units")
          .select("product_id, asking_price, condition_grade, sold_at")
          .eq("buyer_id", who.customerId)
          .eq("status", "sold")
          .limit(200)
      : Promise.resolve({ data: [] as RawPurchase[] }),
  ]);
  const swipes = (swipesRes.data ?? []) as RawSwipe[];
  const events = (eventsRes.data ?? []) as RawEvent[];
  const purchases = ((unitsRes.data ?? []) as RawPurchase[]).map((u) => ({ ...u, asking_price: Number(u.asking_price) }));

  const ids = [
    ...new Set([
      ...swipes.map((s) => s.product_id),
      ...events.map((e) => e.product_id).filter((x): x is string => !!x),
      ...purchases.map((u) => u.product_id),
    ]),
  ];
  const products = await loadTasteProducts(client, ids);
  const obs = buildObservations({ products, swipes, events, purchases });
  return { obs, model: fitTaste(obs), products, purchasedIds: new Set(purchases.map((p) => p.product_id)) };
}

/** Products by id, from the products table (staff/service role). */
export async function loadTasteProducts(client: Client, ids: string[]): Promise<Map<string, TasteProduct>> {
  const map = new Map<string, TasteProduct>();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const { data, error } = await client.from("products").select(TASTE_PRODUCT_COLUMNS).in("id", chunk);
    if (error) {
      // Before 0050 runs: same rows, tags inferred from the name.
      const { data: base } = await client.from("products").select(BASE_PRODUCT_COLUMNS).in("id", chunk);
      for (const p of base ?? []) map.set(p.id, toTasteProduct(p));
      continue;
    }
    for (const p of data ?? []) map.set(p.id, toTasteProduct(p));
  }
  return map;
}

/** Everything for sale right now (public views), for ranking picks. */
export async function loadInStock(client: Client): Promise<{ products: Map<string, TasteProduct>; units: StockUnit[] }> {
  const [productsRes, { data: units }] = await Promise.all([
    client.from("products_public").select(TASTE_PRODUCT_COLUMNS).eq("status", "live").limit(2000),
    client
      .from("units_public")
      .select("id, product_id, size, condition_grade, asking_price, unit_photos")
      .eq("status", "available")
      .limit(10000),
  ]);
  const products = productsRes.error
    ? (await client.from("products_public").select(BASE_PRODUCT_COLUMNS).eq("status", "live").limit(2000)).data
    : productsRes.data;
  return {
    products: new Map((products ?? []).map((p) => [p.id, toTasteProduct(p)])),
    units: (units ?? [])
      .filter((u) => u.asking_price != null)
      .map((u) => ({ ...u, asking_price: Number(u.asking_price), unit_photos: u.unit_photos ?? [] })),
  };
}
