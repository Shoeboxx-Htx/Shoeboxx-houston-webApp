import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { demandBoard, type DemandRow } from "@/lib/hunt/rules";
import { normalizeSize } from "@/lib/sizes";
import type { HuntConditionPref } from "@/lib/constants";

export interface HuntBoardRow extends DemandRow {
  label: string;
  slug: string | null;
  /** Pairs of this style + size available right now. */
  inStock: number;
  people: { customerId: string | null; email: string | null; conditionPref: HuntConditionPref; maxPrice: number | null; createdAt: string }[];
}

export interface HuntBoard {
  openEntries: number;
  people: number;
  offers30d: number;
  sold30d: number;
  rows: HuntBoardRow[];
  searches: { query: string; waiting: number; sizes: string[]; latest: string }[];
}

/** The owner's buying list: who's waiting for what (staff RLS). */
export async function getHuntBoard(): Promise<HuntBoard> {
  const supabase = await createSupabaseServerClient();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data: entries, error }, { data: offers }] = await Promise.all([
    supabase
      .from("waitlist_entries")
      .select("id, customer_id, email, product_id, query, size, condition_pref, max_price, source, created_at")
      .eq("status", "open")
      .order("created_at", { ascending: true })
      .limit(5000),
    supabase.from("hunt_offers").select("id, order_id, created_at").gte("created_at", since),
  ]);
  if (error) throw new Error(`hunt list: ${error.message}`);
  const list = entries ?? [];

  const productIds = [...new Set(list.map((e) => e.product_id).filter((x): x is string => !!x))];
  const [{ data: products }, { data: units }] = productIds.length
    ? await Promise.all([
        supabase.from("products").select("id, brand, model, colorway, slug").in("id", productIds),
        supabase.from("units").select("product_id, size").in("product_id", productIds).eq("status", "available"),
      ])
    : [{ data: [] }, { data: [] }];
  const byId = new Map((products ?? []).map((p) => [p.id, p]));

  const rows: HuntBoardRow[] = demandBoard(list).map((r) => {
    const p = byId.get(r.productId);
    const people = list
      .filter((e) => e.product_id === r.productId && (e.size ?? null) === r.size)
      .map((e) => ({
        customerId: e.customer_id,
        email: e.email,
        conditionPref: e.condition_pref,
        maxPrice: e.max_price != null ? Number(e.max_price) : null,
        createdAt: e.created_at,
      }));
    const inStock = (units ?? []).filter(
      (u) => u.product_id === r.productId && (!r.size || normalizeSize(u.size) === normalizeSize(r.size)),
    ).length;
    return {
      ...r,
      label: p ? `${p.brand} ${p.model}${p.colorway ? ` "${p.colorway}"` : ""}` : "Unknown pair",
      slug: p?.slug ?? null,
      inStock,
      people,
    };
  });

  const searchMap = new Map<string, { query: string; waiting: number; sizes: Set<string>; latest: string }>();
  for (const e of list) {
    if (e.product_id || !e.query) continue;
    const key = e.query.trim().toLowerCase();
    const g = searchMap.get(key) ?? { query: e.query.trim(), waiting: 0, sizes: new Set<string>(), latest: e.created_at };
    g.waiting++;
    if (e.size) g.sizes.add(e.size);
    if (e.created_at > g.latest) g.latest = e.created_at;
    searchMap.set(key, g);
  }

  return {
    openEntries: list.length,
    people: new Set(list.map((e) => e.customer_id ?? e.email)).size,
    offers30d: (offers ?? []).length,
    sold30d: (offers ?? []).filter((o) => !!o.order_id).length,
    rows,
    searches: [...searchMap.values()]
      .sort((a, b) => b.waiting - a.waiting)
      .map((g) => ({ ...g, sizes: [...g.sizes] })),
  };
}
