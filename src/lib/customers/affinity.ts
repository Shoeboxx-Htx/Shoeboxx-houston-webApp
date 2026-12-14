/**
 * Taste profile from what someone did: views, sizes picked, checkouts, Hunt
 * List joins, swipes and purchases. Pure, so it's testable and shared by the
 * admin profile and the swipe deck's "Your taste" card.
 */

export type SignalKind =
  | "view"
  | "size_select"
  | "checkout_start"
  | "hunt_join"
  | "purchase"
  | "swipe_like"
  | "swipe_hunt"
  | "swipe_pass";

export const SIGNAL_WEIGHTS: Record<SignalKind, number> = {
  view: 1,
  size_select: 2,
  checkout_start: 4,
  swipe_like: 3,
  hunt_join: 5,
  swipe_hunt: 5,
  purchase: 8,
  swipe_pass: -1,
};

export interface Signal {
  kind: SignalKind;
  brand?: string | null;
  /** "Jordan 1 Retro High" — the model line, without colorway. */
  model?: string | null;
  /** Price they saw or paid (swipes, purchases). */
  price?: number | null;
  /** Card / pair condition, for the used-vs-new stance. */
  condition?: "new" | "used" | null;
  at?: string;
}

export interface Affinity {
  label: string;
  score: number;
  /** 0–100, relative to the top entry. */
  pct: number;
}

export interface TasteProfile {
  brands: Affinity[];
  models: Affinity[];
  /** p25–p75 of prices they said yes to or paid; null without enough data. */
  priceBand: { low: number; high: number } | null;
  /** How they feel about used pairs. */
  usedStance: "new_only" | "used_ok" | "prefers_used" | "unknown";
  /** One line: "Jordan-heavy, clean used OK, $250–350". */
  summary: string;
  signals: number;
}

function rank(map: Map<string, number>, limit: number): Affinity[] {
  const list = [...map.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const top = list[0]?.[1] ?? 1;
  return list.slice(0, limit).map(([label, score]) => ({ label, score, pct: Math.round((score / top) * 100) }));
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const round10 = (n: number) => Math.round(n / 10) * 10;

export function tasteProfile(signals: Signal[]): TasteProfile {
  const brands = new Map<string, number>();
  const models = new Map<string, number>();
  const yesPrices: number[] = [];
  const cond = { newYes: 0, newNo: 0, usedYes: 0, usedNo: 0 };

  for (const s of signals) {
    const w = SIGNAL_WEIGHTS[s.kind];
    if (s.brand) brands.set(s.brand, (brands.get(s.brand) ?? 0) + w);
    if (s.model) {
      const key = s.brand && !s.model.toLowerCase().startsWith(s.brand.toLowerCase()) ? `${s.brand} ${s.model}` : s.model;
      models.set(key, (models.get(key) ?? 0) + w);
    }
    const yes = s.kind === "swipe_like" || s.kind === "swipe_hunt" || s.kind === "purchase";
    if (yes && s.price && s.price > 0) yesPrices.push(s.price);
    if (s.condition && (yes || s.kind === "swipe_pass")) {
      if (s.condition === "new") cond[yes ? "newYes" : "newNo"]++;
      else cond[yes ? "usedYes" : "usedNo"]++;
    }
  }

  yesPrices.sort((a, b) => a - b);
  const priceBand =
    yesPrices.length >= 3
      ? { low: round10(quantile(yesPrices, 0.25)), high: round10(quantile(yesPrices, 0.75)) }
      : yesPrices.length > 0
        ? { low: round10(yesPrices[0]), high: round10(yesPrices[yesPrices.length - 1]) }
        : null;

  let usedStance: TasteProfile["usedStance"] = "unknown";
  const usedSeen = cond.usedYes + cond.usedNo;
  const newSeen = cond.newYes + cond.newNo;
  if (usedSeen >= 3) {
    const usedRate = cond.usedYes / usedSeen;
    const newRate = newSeen > 0 ? cond.newYes / newSeen : 0.5;
    if (usedRate < 0.15) usedStance = "new_only";
    else if (usedRate > newRate + 0.15) usedStance = "prefers_used";
    else usedStance = "used_ok";
  }

  const b = rank(brands, 6);
  const parts: string[] = [];
  if (b[0]) parts.push(b[1] && b[1].pct >= 70 ? `${b[0].label} & ${b[1].label}` : `${b[0].label}-heavy`);
  if (usedStance === "new_only") parts.push("deadstock only");
  if (usedStance === "used_ok") parts.push("clean used OK");
  if (usedStance === "prefers_used") parts.push("loves a used deal");
  if (priceBand) {
    parts.push(
      priceBand.low === priceBand.high ? `around $${priceBand.low}` : `$${priceBand.low}–${priceBand.high}`,
    );
  }

  return {
    brands: b,
    models: rank(models, 6),
    priceBand,
    usedStance,
    summary: parts.length ? parts.join(", ") : "Still learning your taste",
    signals: signals.length,
  };
}
