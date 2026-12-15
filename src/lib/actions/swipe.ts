"use server";

import { z } from "zod";
import { cookies } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { currentShopper, ensureAnonId, identifyShopper } from "@/lib/customers/identity";
import { logCustomerEvent } from "@/lib/customers/events";
import { allowPerHour } from "@/lib/rate-limit";
import { upsertHuntEntry } from "@/lib/hunt/matching";
import { buildDeck, SWIPE_KINDS, SWIPE_KIND_CATEGORIES, type DeckStyle, type SwipeCard, type SwipeKind } from "@/lib/swipe/deck-rules";
import { cardPrice } from "@/lib/swipe/pricing";
import { loadInStock, loadShopperTaste } from "@/lib/taste/load";
import { shopperInsights, tasteIdentity, type ShopperInsight, type TasteIdentity } from "@/lib/taste/insights";
import { rankPicks } from "@/lib/taste/picks";
import { chip } from "@/lib/taste/phrases";
import { styleAttributes } from "@/lib/taste/attributes";
import { tasteProbability } from "@/lib/taste/model";

/** Swipes before the deck starts leaning toward their taste. */
const TASTE_DECK_AFTER = 12;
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

  // After enough swipes, lean the deck toward their taste (still exploring).
  let score: ((s: DeckStyle, c: SwipeCard) => number) | undefined;
  if (ready && seen.size >= TASTE_DECK_AFTER) {
    const taste = await loadShopperTaste(admin, shopper.customerId ? { customerId: shopper.customerId } : { anonId });
    if (taste && taste.model.confidence !== "none") {
      const model = taste.model;
      const attrs = new Map<string, ReturnType<typeof styleAttributes>>();
      score = (s, c) => {
        let a = attrs.get(s.id);
        if (!a) {
          a = styleAttributes(s);
          attrs.set(s.id, a);
        }
        return tasteProbability(model, { brand: s.brand, category: s.category, attrs: a, price: c.price, retail: s.retail_price, condition: c.condition });
      };
    }
  }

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
          score,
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

export interface ResultItem {
  productId: string;
  slug: string;
  brand: string;
  model: string;
  colorway: string | null;
  image: string | null;
}

export interface InStockMatch extends ResultItem {
  unitId: string;
  size: string;
  grade: string;
  price: number;
}

/** A pair in stock picked for their taste, with why (short chips). */
export interface TastePick extends InStockMatch {
  why: string[];
}

export interface SwipeResults {
  swiped: number;
  /** Two or three short things about their taste. Deliberately light. */
  insights: ShopperInsight[];
  identity: TasteIdentity;
  /** In stock in their size and matches their taste (not swiped yet). */
  picks: TastePick[];
  /** Styles they said yes to that are at the store now, in their sizes. */
  inStock: InStockMatch[];
  /** "Notify me" styles not in stock. */
  notify: ResultItem[];
  /** Liked (not "notify") styles not in stock in their sizes. */
  liked: ResultItem[];
  identified: boolean;
}

/** Everything this shopper swiped, summed up, plus what's at the store for them. */
export async function getResultsAction(): Promise<SwipeResults> {
  const anonId = await ensureAnonId();
  const shopper = await currentShopper();
  const admin = createSupabaseAdminClient();
  const prefs = await readSwipePrefs(shopper.customerId);

  let q = admin
    .from("swipes")
    .select("product_id, action, created_at")
    .order("created_at", { ascending: false })
    .limit(1000);
  q = shopper.customerId ? q.eq("customer_id", shopper.customerId) : q.eq("anon_id", anonId);
  const [{ data: swipes }, taste, stock] = await Promise.all([
    q,
    loadShopperTaste(admin, shopper.customerId ? { customerId: shopper.customerId } : { anonId }),
    loadInStock(admin),
  ]);
  const ids = [...new Set((swipes ?? []).map((s) => s.product_id))];

  const pub = createSupabasePublicClient();
  const [{ data: products }, { data: units }] = ids.length
    ? await Promise.all([
        pub.from("products_public").select("id, slug, brand, model, colorway, category, hero_images, status").in("id", ids.slice(0, 1000)),
        pub
          .from("units_public")
          .select("id, product_id, size, condition_grade, status, asking_price, unit_photos")
          .in("product_id", ids.slice(0, 1000))
          .eq("status", "available")
          .limit(5000),
      ])
    : [{ data: [] }, { data: [] }];
  const byId = new Map((products ?? []).map((p) => [p.id, p]));

  // Latest action per style.
  const latest = new Map<string, "pass" | "like" | "hunt">();
  for (const s of swipes ?? []) if (!latest.has(s.product_id)) latest.set(s.product_id, s.action);

  const shoe = new Set(prefs.shoeSizes.map(normalizeSize));
  const apparel = new Set(prefs.apparelSizes.map(normalizeSize));
  const fits = (category: string, size: string) => {
    const n = normalizeSize(size);
    if (category === "sneakers") return shoe.has(n);
    if (category === "apparel") return apparel.has(n);
    return true;
  };

  const item = (p: NonNullable<ReturnType<typeof byId.get>>): ResultItem => ({
    productId: p.id,
    slug: p.slug,
    brand: p.brand,
    model: p.model,
    colorway: p.colorway,
    image: p.hero_images?.[0] ?? null,
  });

  const inStock: InStockMatch[] = [];
  const notify: ResultItem[] = [];
  const liked: ResultItem[] = [];
  for (const [productId, action] of latest) {
    if (action === "pass") continue;
    const p = byId.get(productId);
    if (!p) continue;
    const mine = p.status === "live"
      ? (units ?? [])
          .filter((u) => u.product_id === productId && u.asking_price != null && fits(p.category, u.size))
          .sort((a, b) => Number(a.asking_price) - Number(b.asking_price))
      : [];
    if (mine.length) {
      for (const u of mine.slice(0, 3)) {
        inStock.push({
          ...item(p),
          image: u.unit_photos?.[0] ?? item(p).image,
          unitId: u.id,
          size: u.size,
          grade: u.condition_grade,
          price: Number(u.asking_price),
        });
      }
    } else if (action === "hunt") notify.push(item(p));
    else liked.push(item(p));
  }

  let picks: TastePick[] = [];
  if (taste && taste.model.confidence !== "none") {
    const allowed = new Set(prefs.kinds.flatMap((k) => SWIPE_KIND_CATEGORIES[k]));
    picks = rankPicks({
      model: taste.model,
      products: new Map([...stock.products].filter(([, p]) => allowed.has(p.category))),
      units: stock.units,
      shoeSizes: prefs.kinds.includes("shoes") ? prefs.shoeSizes : [],
      apparelSizes: prefs.kinds.includes("clothing") ? prefs.apparelSizes : [],
      exclude: new Set([...latest.keys(), ...taste.purchasedIds]),
      limit: 4,
      needReason: true,
    }).map((p) => ({
        productId: p.productId,
        slug: p.slug,
        brand: p.brand,
        model: p.model,
        colorway: p.colorway,
        image: p.image,
        unitId: p.unitId,
        size: p.size,
        grade: p.grade,
        price: p.price,
        why: p.reasons.slice(0, 2).map(chip),
      }));
  }

  return {
    swiped: latest.size,
    insights: taste ? shopperInsights(taste.model, taste.obs) : [],
    identity: taste ? tasteIdentity(taste.model) : { title: "Still figuring it out", traits: [] },
    picks,
    inStock,
    notify,
    liked,
    identified: !!shopper.customerId && !!shopper.email,
  };
}
