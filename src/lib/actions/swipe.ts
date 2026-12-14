"use server";

import { z } from "zod";
import { cookies } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { currentShopper, ensureAnonId, identifyShopper } from "@/lib/customers/identity";
import { logCustomerEvent } from "@/lib/customers/events";
import { allowPerHour } from "@/lib/rate-limit";
import { upsertHuntEntry } from "@/lib/hunt/matching";
import { buildDeck, SWIPE_KINDS, type DeckStyle, type SwipeCard, type SwipeKind } from "@/lib/swipe/deck-rules";
import { cardPrice } from "@/lib/swipe/pricing";
import { tasteProfile, type Signal, type TasteProfile } from "@/lib/customers/affinity";
import { cleanSizeList, normalizeSize } from "@/lib/sizes";
import { PREFS_COOKIE, parsePrefsCookie, prefsComplete, readSwipePrefs, type SwipePrefs } from "@/lib/swipe/prefs";

const prefsSchema = z.object({
  kinds: z.array(z.enum(SWIPE_KINDS)).min(1, "Pick shoes, clothing or both.").max(2),
  shoeSizes: z.array(z.string().max(12)).max(12),
  apparelSizes: z.array(z.string().max(12)).max(12),
});

export interface DeckState {
  prefs: SwipePrefs;
  ready: boolean;
  identified: boolean;
  cards: SwipeCard[];
  swipedBefore: number;
}

/** Start (or continue) the deck. Saves preferences when given. */
export async function getDeckAction(input?: z.input<typeof prefsSchema>): Promise<DeckState> {
  const anonId = await ensureAnonId();
  const shopper = await currentShopper();
  const admin = createSupabaseAdminClient();

  let prefs = await readSwipePrefs(shopper.customerId);
  if (input) {
    const parsed = prefsSchema.safeParse(input);
    if (parsed.success) {
      const kinds = [...new Set(parsed.data.kinds)];
      prefs = {
        kinds,
        // Sizes for a kind they didn't pick are kept, just not used.
        shoeSizes: cleanSizeList(parsed.data.shoeSizes),
        apparelSizes: cleanSizeList(parsed.data.apparelSizes),
      };
      (await cookies()).set(
        PREFS_COOKIE,
        `k=${kinds.join(",")}|s=${prefs.shoeSizes.join(",")}|a=${prefs.apparelSizes.join(",")}`,
        {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 60 * 60 * 24 * 365,
        },
      );
      if (shopper.customerId) {
        const update: { shoe_sizes?: string[]; apparel_sizes?: string[] } = {};
        if (prefs.shoeSizes.length) update.shoe_sizes = prefs.shoeSizes;
        if (prefs.apparelSizes.length) update.apparel_sizes = prefs.apparelSizes;
        if (Object.keys(update).length) await admin.from("customers").update(update).eq("id", shopper.customerId);
      }
    }
  }
  const ready = prefsComplete(prefs);

  // Styles swiped in the last 30 days are skipped.
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  let seenQuery = admin.from("swipes").select("product_id").gte("created_at", since).limit(5000);
  seenQuery = shopper.customerId ? seenQuery.eq("customer_id", shopper.customerId) : seenQuery.eq("anon_id", anonId);
  const { data: seenRows } = await seenQuery;
  const seen = new Set((seenRows ?? []).map((r) => r.product_id));

  const pub = createSupabasePublicClient();
  const [{ data: products }, { data: units }] = await Promise.all([
    pub.from("products_public").select("*").limit(2000),
    pub
      .from("units_public")
      .select("id, product_id, size, condition_grade, status, asking_price, unit_photos")
      .in("status", ["available", "sold"])
      .limit(10000),
  ]);
  const byProduct = new Map<string, DeckStyle["units"]>();
  for (const u of units ?? []) {
    const list = byProduct.get(u.product_id) ?? [];
    list.push({
      id: u.id,
      size: u.size,
      condition_grade: u.condition_grade,
      status: u.status,
      asking_price: u.asking_price != null ? Number(u.asking_price) : null,
      unit_photos: u.unit_photos ?? [],
    });
    byProduct.set(u.product_id, list);
  }
  const styles: DeckStyle[] = (products ?? []).map((p) => ({
    ...p,
    retail_price: p.retail_price != null ? Number(p.retail_price) : null,
    comeback_price_new: p.comeback_price_new != null ? Number(p.comeback_price_new) : null,
    comeback_price_used: p.comeback_price_used != null ? Number(p.comeback_price_used) : null,
    units: byProduct.get(p.id) ?? [],
  }));

  return {
    prefs,
    ready,
    identified: !!shopper.customerId && !!shopper.email,
    cards: ready
      ? buildDeck({
          styles,
          kinds: prefs.kinds,
          sizes: { shoe: prefs.kinds.includes("shoes") ? prefs.shoeSizes : [], apparel: prefs.kinds.includes("clothing") ? prefs.apparelSizes : [] },
          seen,
        })
      : [],
    swipedBefore: seen.size,
  };
}

const swipeSchema = z.object({
  productId: z.string().uuid(),
  unitId: z.string().uuid().nullable(),
  kind: z.enum(["in_stock", "comeback", "discovery", "condition_pair"]),
  condition: z.enum(["new", "used"]),
  size: z.string().trim().max(20).nullable(),
  action: z.enum(["pass", "like", "hunt"]),
  dwellMs: z.number().int().min(0).max(600000),
});

export interface SwipeResult {
  ok: boolean;
  /** In-stock card liked: "It's here. Buy it?" */
  buyUrl?: string;
  /** A hunt was saved as a Hunt List entry (identified shoppers). */
  hunted?: boolean;
  /** Hunt saved but needs an email before it can alert. */
  huntNeedsEmail?: boolean;
}

/**
 * Record one swipe. The price is recomputed here from the card (the browser's
 * price is never trusted). "Notify me" joins the Hunt List with the card price
 * as the max price; plain likes never trigger alerts.
 */
export async function recordSwipeAction(input: z.input<typeof swipeSchema>): Promise<SwipeResult> {
  const parsed = swipeSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  if (!(await allowPerHour("swipe", 600))) return { ok: false };
  const s = parsed.data;
  const anonId = await ensureAnonId();
  const shopper = await currentShopper();
  const admin = createSupabaseAdminClient();

  const { data: product } = await admin
    .from("products")
    .select("id, slug, brand, status, retail_price, comeback_price_new, comeback_price_used")
    .eq("id", s.productId)
    .maybeSingle();
  if (!product || product.status === "draft") return { ok: false };

  let price: number | null = null;
  let unitId: string | null = null;
  if (s.kind === "in_stock" && s.unitId) {
    const { data: u } = await admin
      .from("units")
      .select("id, asking_price, status, product_id")
      .eq("id", s.unitId)
      .maybeSingle();
    if (u && u.product_id === product.id) {
      unitId = u.id;
      price = Number(u.asking_price);
    }
  } else {
    price = cardPrice(
      {
        retail_price: product.retail_price != null ? Number(product.retail_price) : null,
        comeback_price_new: product.comeback_price_new != null ? Number(product.comeback_price_new) : null,
        comeback_price_used: product.comeback_price_used != null ? Number(product.comeback_price_used) : null,
      },
      s.condition,
    );
  }
  const size = s.size ? normalizeSize(s.size) || null : null;

  const { error } = await admin.from("swipes").insert({
    customer_id: shopper.customerId,
    anon_id: anonId,
    product_id: product.id,
    unit_id: unitId,
    size,
    condition: s.condition,
    shown_price: price,
    action: s.action,
    dwell_ms: s.dwellMs,
    deck_source: s.kind,
  });
  if (error) return { ok: false };

  const result: SwipeResult = { ok: true };
  if (s.action !== "pass" && s.kind === "in_stock") result.buyUrl = `/product/${product.slug}`;
  if (s.action === "hunt" && s.kind !== "in_stock") {
    if (shopper.customerId && shopper.email) {
      await upsertHuntEntry({
        customerId: shopper.customerId,
        email: shopper.email,
        productId: product.id,
        query: null,
        size,
        conditionPref: s.condition,
        maxPrice: price,
        source: "swipe",
      });
      await logCustomerEvent({
        type: "hunt_join",
        customerId: shopper.customerId,
        anonId,
        productId: product.id,
        size,
        brand: product.brand,
        props: { source: "swipe", max: price },
      });
      result.hunted = true;
    } else {
      result.huntNeedsEmail = true;
    }
  }
  return result;
}

const identifySchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  emailOptIn: z.boolean().default(false),
});

/**
 * "Save your hunt list and get first dibs": attach this browser's swipes to a
 * profile and turn its "Notify me" swipes into Hunt List entries.
 */
export async function identifyFromSwipeAction(
  input: z.input<typeof identifySchema>,
): Promise<{ ok: boolean; message: string; hunts?: number }> {
  const parsed = identifySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Enter a valid email." };
  if (!(await allowPerHour("swipe_identify", 10))) return { ok: false, message: "Too many tries. Try again later." };

  const anonId = await ensureAnonId();
  const customerId = await identifyShopper({ email: parsed.data.email, source: "swipe" });
  if (!customerId) return { ok: false, message: "Couldn't save that. Try again." };

  const admin = createSupabaseAdminClient();
  if (parsed.data.emailOptIn) await admin.from("customers").update({ email_opt_in: true }).eq("id", customerId);

  // Sizes picked in the deck become profile sizes if they had none.
  const { data: c } = await admin.from("customers").select("shoe_sizes, apparel_sizes").eq("id", customerId).maybeSingle();
  const deck = parsePrefsCookie((await cookies()).get(PREFS_COOKIE)?.value);
  if (c && deck) {
    const update: { shoe_sizes?: string[]; apparel_sizes?: string[] } = {};
    if (c.shoe_sizes.length === 0 && deck.shoeSizes.length) update.shoe_sizes = deck.shoeSizes;
    if (c.apparel_sizes.length === 0 && deck.apparelSizes.length) update.apparel_sizes = deck.apparelSizes;
    if (Object.keys(update).length) await admin.from("customers").update(update).eq("id", customerId);
  }

  // Hunts from before they identified -> Hunt List entries.
  const { data: hunts } = await admin
    .from("swipes")
    .select("product_id, size, condition, shown_price, deck_source")
    .eq("customer_id", customerId)
    .eq("action", "hunt")
    .neq("deck_source", "in_stock")
    .gte("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
    .limit(100);
  let made = 0;
  const done = new Set<string>();
  for (const h of hunts ?? []) {
    const key = `${h.product_id}|${h.size ?? ""}`;
    if (done.has(key)) continue;
    done.add(key);
    const entry = await upsertHuntEntry({
      customerId,
      email: parsed.data.email,
      productId: h.product_id,
      query: null,
      size: h.size,
      conditionPref: h.condition,
      maxPrice: h.shown_price != null ? Number(h.shown_price) : null,
      source: "swipe",
    });
    if (entry) made++;
  }
  await logCustomerEvent({ type: "signup", customerId, anonId, props: { source: "swipe" } });
  return {
    ok: true,
    hunts: made,
    message: made
      ? `Saved. We'll email you first if ${made === 1 ? "that one comes" : `any of those ${made} come`} in.`
      : "Saved. Your swipes are on your profile now.",
  };
}

/** "Your taste" from this shopper's swipes (and purchases/hunts if known). */
export async function getTasteAction(): Promise<TasteProfile> {
  const anonId = await ensureAnonId();
  const shopper = await currentShopper();
  const admin = createSupabaseAdminClient();
  let q = admin
    .from("swipes")
    .select("product_id, action, shown_price, condition")
    .order("created_at", { ascending: false })
    .limit(500);
  q = shopper.customerId ? q.eq("customer_id", shopper.customerId) : q.eq("anon_id", anonId);
  const { data: swipes } = await q;
  const ids = [...new Set((swipes ?? []).map((s) => s.product_id))];
  const { data: products } = ids.length
    ? await admin.from("products").select("id, brand, model").in("id", ids)
    : { data: [] as { id: string; brand: string; model: string }[] };
  const byId = new Map((products ?? []).map((p) => [p.id, p]));
  const signals: Signal[] = (swipes ?? []).map((s) => ({
    kind: s.action === "like" ? "swipe_like" : s.action === "hunt" ? "swipe_hunt" : "swipe_pass",
    brand: byId.get(s.product_id)?.brand,
    model: byId.get(s.product_id)?.model,
    price: s.shown_price != null ? Number(s.shown_price) : null,
    condition: s.condition,
  }));
  return tasteProfile(signals);
}
