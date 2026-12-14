import { normalizeSize } from "@/lib/sizes";
import { cardPrice, type PriceableStyle } from "@/lib/swipe/pricing";
import type { ConditionGrade } from "@/lib/constants";

/**
 * Builds a swipe deck (Site v2 plan): sold styles ("if it came back"), pairs
 * in stock in the shopper's size, ~20% discovery, and now and then the same
 * style new AND used at different prices to learn the discount each person
 * needs. Pure (inject the random source) so it's testable.
 */

export type DeckSourceKind = "in_stock" | "comeback" | "discovery" | "condition_pair";

export interface DeckStyle extends PriceableStyle {
  id: string;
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

export const DECK_SIZE = 30;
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
  sizes: string[];
  /** Styles this shopper swiped recently (skipped). */
  seen: Set<string>;
  rand?: () => number;
  now?: Date;
  size?: number;
}): SwipeCard[] {
  const rand = opts.rand ?? Math.random;
  const now = opts.now ?? new Date();
  const total = opts.size ?? DECK_SIZE;
  const mySizes = new Set(opts.sizes.map(normalizeSize).filter(Boolean));
  const primary = opts.sizes[0] ?? null;

  const inStock: SwipeCard[] = [];
  const comeback: SwipeCard[] = [];
  const discovery: SwipeCard[] = [];
  const pairs: SwipeCard[][] = [];

  for (const s of opts.styles) {
    if (s.status === "draft" || opts.seen.has(s.id)) continue;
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
      .filter((u) => mySizes.has(normalizeSize(u.size)))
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

  // Priced cards first within each pool, then shuffled.
  const priced = (cards: SwipeCard[]) => [
    ...shuffle(cards.filter((c) => c.price != null), rand),
    ...shuffle(cards.filter((c) => c.price == null), rand),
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
  return shuffle(units, rand).flat().slice(0, total + 1);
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
