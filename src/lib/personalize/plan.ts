/**
 * Decide which personal email (if any) a customer gets today. Pure, so the
 * rules are testable:
 *
 *   - At most one personal email per customer per day.
 *   - Markdown alert: a pair in their size, of a product they viewed / liked /
 *     hunted / started checkout on, was marked down in the last 36 hours and is
 *     still at that price. Never the same pair twice; at most every 3 days.
 *     The markdown is a store event (same price for everyone).
 *   - New in your size: weekly, only when something new came in, on their
 *     usual weekday when we know it (never later than 8 days).
 *   - Sent at the hour they're usually online (or the hour they chose).
 */
import { availableUnits, type ProductWithUnits } from "@/lib/domain/product";
import { normalizeSize } from "@/lib/sizes";
import { newInYourSize, type ShopperTaste } from "@/lib/personalize/rank";
import { nextSendAt, sendPattern, storeWeekday } from "@/lib/personalize/send-time";
import type { PersonalEmailKind } from "@/lib/types/database";

const DAY = 86_400_000;

export const PLAN_RULES = {
  dropLookbackHours: 36,
  dropMinGapDays: 3,
  weeklyMinGapDays: 6.5,
  weeklyMaxGapDays: 8,
  maxItems: 6,
} as const;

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
  interestedIn: ReadonlySet<string>;
  visits: readonly string[];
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
  if (daysSince(history, null, now) < 0.75) return null; // one a day

  const pattern = sendPattern(input.visits, { fixedHour: customer.preferredSendHour });
  const sendAt = nextSendAt(pattern.hour, now);
  const byId = new Map(input.catalog.map((p) => [p.id, p]));

  // ---- Markdown alert ----
  if (customer.alertPriceDrops && daysSince(history, "price_drop", now) >= PLAN_RULES.dropMinGapDays) {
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

  // ---- New this week in your size ----
  if (customer.alertNewInSize) {
    const gap = daysSince(history, "new_in_size", now);
    const rightDay = pattern.weekday == null || pattern.weekday === storeWeekday(sendAt);
    if (gap >= PLAN_RULES.weeklyMinGapDays && (rightDay || gap >= PLAN_RULES.weeklyMaxGapDays)) {
      const alreadySent = new Set(history.filter((h) => h.kind === "new_in_size").flatMap((h) => h.unit_ids));
      const since = +now - 7 * DAY;
      const items: PlanItem[] = [];
      for (const p of newInYourSize(input.catalog, taste, 7, +now)) {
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
  }
  return null;
}
