import { normalizeSize } from "@/lib/sizes";
import { cardPrice, type PriceableStyle } from "@/lib/swipe/pricing";
import type { Category, ConditionGrade } from "@/lib/constants";

/**
 * Builds a swipe deck (Site v2 plan): sold styles ("if it came back"), pairs
 * in stock in the shopper's size, ~20% discovery, and now and then the same
 * style new AND used at different prices to learn the discount each person
 * needs. Pure (inject the random source) so it's testable.
 */

export type DeckSourceKind = "in_stock" | "comeback" | "discovery" | "condition_pair";

export interface DeckStyle extends PriceableStyle {
  id: string;
  category: Category;
  slug: string;
  brand: string;
  model: string;
  colorway: string | null;
  status: "live" | "archived" | "draft";
  hero_images: string[];
  units: { id: string; size: string; condition_grade: ConditionGrade; status: string; asking_price: number | null; unit_photos: string[] }[];
}

export interface SwipeCard {
  key: string;
  productId: string;
  slug: string;
  brand: string;
  model: string;
  colorway: string | null;
  image: string | null;
  kind: DeckSourceKind;
  condition: "new" | "used";
  price: number | null;
  size: string | null;
  unitId: string | null;
  grade: ConditionGrade | null;
}

export const DECK_SIZE = 120;

/** What the shopper chose to swipe on. */
export const SWIPE_KINDS = ["shoes", "clothing"] as const;
export type SwipeKind = (typeof SWIPE_KINDS)[number];

/** Which catalog categories each swipe choice covers. */
export const SWIPE_KIND_CATEGORIES: Record<SwipeKind, Category[]> = {
  shoes: ["sneakers"],
  clothing: ["apparel", "accessories"],
};

export interface DeckSizes {
  shoe: string[];
  apparel: string[];
}

/** One-size items (accessories) match any shopper. */
const ONE_SIZE = new Set(["OS", "ONE SIZE", "O/S"]);
const IN_STOCK_SHARE = 0.3;
const DISCOVERY_SHARE = 0.2;
const CONDITION_PAIR_SHARE = 0.15;

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const isUsed = (g: ConditionGrade) => g !== "DS";

export function buildDeck(opts: {
  styles: DeckStyle[];
  /** Shoes, clothing or both. */
  kinds: SwipeKind[];
  sizes: DeckSizes;
  /** Styles this shopper swiped recently (skipped). */
  seen: Set<string>;
  rand?: () => number;
  now?: Date;
  size?: number;
  /**
   * Optional taste match (0–1) for a card, from the shopper's taste model.
   * When given, better matches are more likely to make the deck and come up
   * sooner; randomness keeps exploring so the model keeps learning.
   */
  score?: (style: DeckStyle, card: SwipeCard) => number;
}): SwipeCard[] {
  const rand = opts.rand ?? Math.random;
  const now = opts.now ?? new Date();
  const total = opts.size ?? DECK_SIZE;
  const shoeSizes = new Set(opts.sizes.shoe.map(normalizeSize).filter(Boolean));
  const apparelSizes = new Set(opts.sizes.apparel.map(normalizeSize).filter(Boolean));
  const allowed = new Set(opts.kinds.flatMap((k) => SWIPE_KIND_CATEGORIES[k]));
  const fits = (category: Category, size: string) => {
    const n = normalizeSize(size);
    if (category === "sneakers") return shoeSizes.has(n);
    if (category === "apparel") return apparelSizes.has(n);
    return ONE_SIZE.has(n.toUpperCase()) || apparelSizes.has(n);
  };
  const primaryFor = (category: Category): string | null =>
    category === "sneakers" ? (opts.sizes.shoe[0] ?? null) : category === "apparel" ? (opts.sizes.apparel[0] ?? null) : null;

  const inStock: SwipeCard[] = [];
  const comeback: SwipeCard[] = [];
  const discovery: SwipeCard[] = [];
  const pairs: SwipeCard[][] = [];

  for (const s of opts.styles) {
    if (s.status === "draft" || opts.seen.has(s.id) || !allowed.has(s.category)) continue;
    const primary = primaryFor(s.category);
    const base = {
      productId: s.id,
      slug: s.slug,
      brand: s.brand,
      model: s.model,
      colorway: s.colorway,
      image: s.hero_images[0] ?? null,
    };
    const available = s.units.filter((u) => u.status === "available" && u.asking_price != null);
    const mine = available
      .filter((u) => fits(s.category, u.size))
      .sort((a, b) => Number(a.asking_price) - Number(b.asking_price));

    if (s.status === "live" && mine.length > 0) {
      const u = mine[0];
      inStock.push({
        ...base,
        image: u.unit_photos[0] ?? base.image,
        key: `in:${u.id}`,
        kind: "in_stock",
        condition: isUsed(u.condition_grade) ? "used" : "new",
        price: Number(u.asking_price),
        size: u.size,
        unitId: u.id,
        grade: u.condition_grade,
      });
      continue;
    }

    const sold = s.units.filter((u) => u.status === "sold");
    const comebackCard = (condition: "new" | "used", kind: DeckSourceKind): SwipeCard => ({
      ...base,
      key: `${kind}:${s.id}:${condition}`,
      kind,
      condition,
      price: cardPrice(s, condition, now),
      size: primary,
      unitId: null,
      grade: null,
    });

    if (available.length === 0 && sold.length > 0) {
      const newPrice = cardPrice(s, "new", now);
      const usedPrice = cardPrice(s, "used", now);
      if (newPrice != null && usedPrice != null && rand() < CONDITION_PAIR_SHARE) {
        pairs.push([comebackCard("new", "condition_pair"), comebackCard("used", "condition_pair")]);
      } else {
        const anyNew = sold.some((u) => !isUsed(u.condition_grade));
        comeback.push(comebackCard(anyNew ? "new" : "used", "comeback"));
      }
    } else {
      discovery.push(comebackCard("new", "discovery"));
    }
  }

  const byId = new Map(opts.styles.map((s) => [s.id, s]));
  const scored = (cards: SwipeCard[], exploit: number) => {
    if (!opts.score) return shuffle(cards, rand);
    return cards
      .map((c) => ({ c, k: exploit * opts.score!(byId.get(c.productId)!, c) + (1 - exploit) * rand() }))
      .sort((a, b) => b.k - a.k)
      .map((x) => x.c);
  };
  // Priced cards first within each pool, then shuffled (or taste-ordered).
  const priced = (cards: SwipeCard[]) => [
    ...scored(cards.filter((c) => c.price != null), 0.7),
    ...scored(cards.filter((c) => c.price == null), 0.7),
  ];
  const nIn = Math.min(inStock.length, Math.round(total * IN_STOCK_SHARE));
  const nDisc = Math.min(discovery.length, Math.round(total * DISCOVERY_SHARE));
  const pickedIn = priced(inStock).slice(0, nIn);
  const pickedDisc = priced(discovery).slice(0, nDisc);
  const pickedPairs = shuffle(pairs, rand);
  let remaining = total - pickedIn.length - pickedDisc.length - pickedPairs.length * 2;
  const pickedComeback = priced(comeback).slice(0, Math.max(0, remaining));
  remaining -= pickedComeback.length;
  // Fill any gap from whatever is left.
  const extra = [...priced(inStock).slice(nIn), ...priced(discovery).slice(nDisc)].slice(0, Math.max(0, remaining));

  // Shuffle units of cards (a condition pair stays together, new then used).
  const units: SwipeCard[][] = [
    ...pickedIn.map((c) => [c]),
    ...pickedDisc.map((c) => [c]),
    ...pickedComeback.map((c) => [c]),
    ...extra.map((c) => [c]),
    ...pickedPairs,
  ];
  const ordered = opts.score
    ? units
        .map((u) => ({ u, k: 0.5 * opts.score!(byId.get(u[0].productId)!, u[0]) + 0.5 * rand() }))
        .sort((a, b) => b.k - a.k)
        .map((x) => x.u)
    : shuffle(units, rand);
  return ordered.flat().slice(0, total + 1);
}

/** Small seeded PRNG (mulberry32) for repeatable tests. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
