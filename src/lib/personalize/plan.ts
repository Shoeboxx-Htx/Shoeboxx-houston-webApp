/**
 * Decide which personal email (if any) a customer gets today. Pure, so the
 * rules are testable. Quiet by design:
 *
 *   - At most ONE automatic email per customer every `gapDays` (owner sets it
 *     in Settings, default 14, never less than 7). Markdowns and "new in your
 *     size" share that one slot.
 *   - Markdown alert: a pair in their size, of a style they LIKED or put on
 *     their Hunt List (never just viewed), was marked down in the last 36
 *     hours and is still at that price. Never the same pair twice. The
 *     markdown is a store event (same price for everyone).
 *   - New in your size: only when something new came in since the last one.
 *   - Sent at the hour they chose, else a fixed default hour. We don't learn
 *     send times from browsing.
 */
import { availableUnits, type ProductWithUnits } from "@/lib/domain/product";
import { normalizeSize } from "@/lib/sizes";
import { newInYourSize, type ShopperTaste } from "@/lib/personalize/rank";
import { nextSendAt, sendPattern } from "@/lib/personalize/send-time";
import type { PersonalEmailKind } from "@/lib/types/database";

const DAY = 86_400_000;

export const PLAN_RULES = {
  dropLookbackHours: 36,
  /** Default and floor for the owner's "days between emails" setting. */
  defaultGapDays: 14,
  minGapDays: 7,
  maxGapDays: 90,
  maxItems: 6,
} as const;

/** The owner's setting, clamped to the allowed range. */
export function effectiveGapDays(gapDays: number | null | undefined): number {
  const n = Number(gapDays);
  if (!Number.isFinite(n)) return PLAN_RULES.defaultGapDays;
  return Math.min(PLAN_RULES.maxGapDays, Math.max(PLAN_RULES.minGapDays, Math.round(n)));
}

export interface PlanCustomer {
  id: string;
  alertNewInSize: boolean;
  alertPriceDrops: boolean;
  preferredSendHour: number | null;
}

export interface DropLike {
  unit_id: string;
  product_id: string;
  old_price: number;
  new_price: number;
  created_at: string;
}

export interface HistoryLike {
  kind: PersonalEmailKind;
  created_at: string;
  unit_ids: string[];
}

export interface PlanItem {
  product: ProductWithUnits;
  unitIds: string[];
  /** Markdowns: the price before, for "was $X". */
  wasPrice?: number;
  price: number;
  sizes: string[];
}

export interface EmailPlan {
  kind: PersonalEmailKind;
  sendAt: Date;
  items: PlanItem[];
}

export interface PlanInput {
  now: Date;
  customer: PlanCustomer;
  taste: ShopperTaste;
  /** Styles they liked (swipe) or put on their Hunt List. Views don't count. */
  interestedIn: ReadonlySet<string>;
  /** Owner setting: minimum days between automatic emails to one person. */
  gapDays?: number;
  catalog: ProductWithUnits[];
  drops: readonly DropLike[];
  history: readonly HistoryLike[];
}

function daysSince(history: readonly HistoryLike[], kind: PersonalEmailKind | null, now: Date): number {
  const last = history
    .filter((h) => kind == null || h.kind === kind)
    .reduce((m, h) => Math.max(m, +new Date(h.created_at)), 0);
  return last ? (+now - last) / DAY : Infinity;
}

function fits(p: ProductWithUnits, size: string, sizes: readonly string[]): boolean {
  return p.category === "accessories" || sizes.includes(normalizeSize(size));
}

export function planPersonalEmail(input: PlanInput): EmailPlan | null {
  const { now, customer, taste, history } = input;
  if (!taste.sizes.length) return null;
  const gapDays = effectiveGapDays(input.gapDays);
  // Guard against a run that fires twice: allow a few hours of slack.
  if (daysSince(history, null, now) < gapDays - 0.25) return null;

  const pattern = sendPattern([], { fixedHour: customer.preferredSendHour });
  const sendAt = nextSendAt(pattern.hour, now);
  const byId = new Map(input.catalog.map((p) => [p.id, p]));

  // ---- Markdown alert ----
  if (customer.alertPriceDrops) {
    const alreadySent = new Set(history.filter((h) => h.kind === "price_drop").flatMap((h) => h.unit_ids));
    const since = +now - PLAN_RULES.dropLookbackHours * 3_600_000;
    const items = new Map<string, PlanItem>();
    for (const d of input.drops) {
      if (+new Date(d.created_at) < since || alreadySent.has(d.unit_id)) continue;
      if (!input.interestedIn.has(d.product_id)) continue;
      const p = byId.get(d.product_id);
      const unit = p && availableUnits(p).find((u) => u.id === d.unit_id);
      if (!p || !unit || unit.asking_price !== Number(d.new_price)) continue;
      if (!fits(p, unit.size, taste.sizes)) continue;
      const item = items.get(p.id) ?? { product: p, unitIds: [], price: unit.asking_price, sizes: [] };
      item.unitIds.push(unit.id);
      item.sizes.push(unit.size);
      if (unit.asking_price <= item.price) {
        item.price = unit.asking_price;
        item.wasPrice = Math.max(item.wasPrice ?? 0, Number(d.old_price));
      }
      items.set(p.id, item);
    }
    if (items.size) {
      return { kind: "price_drop", sendAt, items: [...items.values()].slice(0, PLAN_RULES.maxItems) };
    }
  }

  // ---- New in your size (since the last one, at most every gapDays) ----
  if (customer.alertNewInSize) {
    const windowDays = Math.min(gapDays, daysSince(history, "new_in_size", now));
    const alreadySent = new Set(history.filter((h) => h.kind === "new_in_size").flatMap((h) => h.unit_ids));
    const since = +now - windowDays * DAY;
    const items: PlanItem[] = [];
    for (const p of newInYourSize(input.catalog, taste, windowDays, +now)) {
      const units = availableUnits(p).filter(
        (u) => +new Date(u.created_at) >= since && fits(p, u.size, taste.sizes) && !alreadySent.has(u.id),
      );
      if (!units.length) continue;
      items.push({
        product: p,
        unitIds: units.map((u) => u.id),
        price: Math.min(...units.map((u) => u.asking_price)),
        sizes: [...new Set(units.map((u) => u.size))],
      });
      if (items.length >= PLAN_RULES.maxItems) break;
    }
    if (items.length) return { kind: "new_in_size", sendAt, items };
  }
  return null;
}
