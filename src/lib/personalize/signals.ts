import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { tasteProfile, type Signal, type TasteProfile } from "@/lib/customers/affinity";
import { isUsedGrade, type ConditionGrade } from "@/lib/constants";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

export interface Who {
  customerId?: string | null;
  anonId?: string | null;
}

export interface TasteData {
  taste: TasteProfile;
  /**
   * Styles they told us they want: liked or hunted in the swipe deck, or
   * added to their Hunt List. Views alone never count (markdown alerts use
   * this, and an email about something you only glanced at feels like being
   * watched).
   */
  interestedIn: Set<string>;
}

const EVENT_KIND: Record<string, Signal["kind"] | undefined> = {
  product_view: "view",
  size_select: "size_select",
  checkout_start: "checkout_start",
  hunt_join: "hunt_join",
};

/**
 * Everything we know about one shopper's taste, from the server (service
 * role). Reads their own history only; never another shopper's.
 */
export async function loadTasteData(who: Who, admin: Admin = createSupabaseAdminClient()): Promise<TasteData | null> {
  if (!who.customerId && !who.anonId) return null;
  const since = new Date(Date.now() - 180 * 86_400_000).toISOString();

  const eventsQ = admin
    .from("customer_events")
    .select("created_at, type, product_id, brand")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(600);
  const swipesQ = admin
    .from("swipes")
    .select("product_id, action, shown_price, condition, created_at")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(600);

  const [eventsRes, swipesRes, unitsRes] = await Promise.all([
    who.customerId ? eventsQ.eq("customer_id", who.customerId) : eventsQ.eq("anon_id", who.anonId!).is("customer_id", null),
    who.customerId ? swipesQ.eq("customer_id", who.customerId) : swipesQ.eq("anon_id", who.anonId!).is("customer_id", null),
    who.customerId
      ? admin
          .from("units")
          .select("product_id, asking_price, condition_grade, sold_at")
          .eq("buyer_id", who.customerId)
          .eq("status", "sold")
          .limit(200)
      : Promise.resolve({ data: [] as { product_id: string; asking_price: number; condition_grade: ConditionGrade; sold_at: string | null }[] }),
  ]);

  const events = eventsRes.data ?? [];
  const swipes = swipesRes.data ?? [];
  const bought = unitsRes.data ?? [];

  const ids = [
    ...new Set(
      [...events.map((e) => e.product_id), ...swipes.map((s) => s.product_id), ...bought.map((u) => u.product_id)].filter(
        (x): x is string => !!x,
      ),
    ),
  ].slice(0, 800);
  const { data: products } = ids.length
    ? await admin.from("products").select("id, brand, model").in("id", ids)
    : { data: [] as { id: string; brand: string; model: string }[] };
  const byId = new Map((products ?? []).map((p) => [p.id, p]));

  const signals: Signal[] = [];
  const interestedIn = new Set<string>();
  for (const e of events) {
    const kind = EVENT_KIND[e.type];
    if (!kind) continue;
    const p = e.product_id ? byId.get(e.product_id) : undefined;
    if (e.product_id && e.type === "hunt_join") interestedIn.add(e.product_id);
    signals.push({ kind, brand: p?.brand ?? e.brand, model: p?.model ?? null, at: e.created_at });
  }
  for (const s of swipes) {
    const p = byId.get(s.product_id);
    if (s.action !== "pass") interestedIn.add(s.product_id);
    signals.push({
      kind: s.action === "like" ? "swipe_like" : s.action === "hunt" ? "swipe_hunt" : "swipe_pass",
      brand: p?.brand,
      model: p?.model,
      price: s.shown_price != null ? Number(s.shown_price) : null,
      condition: s.condition === "used" ? "used" : "new",
      at: s.created_at,
    });
  }
  for (const u of bought) {
    const p = byId.get(u.product_id);
    signals.push({
      kind: "purchase",
      brand: p?.brand,
      model: p?.model,
      price: Number(u.asking_price),
      condition: isUsedGrade(u.condition_grade) ? "used" : "new",
      at: u.sold_at ?? undefined,
    });
  }

  return {
    taste: tasteProfile(signals),
    interestedIn,
  };
}
