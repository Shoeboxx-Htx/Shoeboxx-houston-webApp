import "server-only";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CATEGORIES, TRADE_IN_CREDIT_BONUS, isUsedGrade, type ConditionGrade } from "@/lib/constants";
import type { Json } from "@/lib/types/database";
import { askClaude, claudeConfigured } from "@/lib/pricing/claude";
import { gatherSignals, signalsForPrompt } from "@/lib/pricing/signals";
import {
  boundSuggestion,
  expectedDaysToSell,
  listingRule,
  markdownRule,
  median,
  round5,
  tradeInRule,
  type ListingSuggestion,
  type MarkdownStep,
  type Sale,
  type TradeInQuote,
} from "@/lib/pricing/rules";

const DAY = 86_400_000;

const VOICE = `You help Shoeboxx Houston, a sneaker and designer resale shop, price one-of-one pairs.
Rules: base prices on the store's own sales first, then demand (Hunt List waitlist, swipe answers, views), then the owner's market comp.
Never price below cost + 10%. Round prices to $5. Reasons are one short line a busy shop owner can read at a glance, with the numbers that matter (e.g. "last 3 sold $310–340 in 7 days, 4 waiting → list at $345").
Sold prices are private: they appear only in this staff tool.`;

async function saveSuggestion(row: {
  kind: "listing" | "markdown" | "trade_in" | "label";
  unitId?: string | null;
  productId?: string | null;
  tradeInId?: string | null;
  input: unknown;
  output: unknown;
  model: string;
  staffId: string | null;
}): Promise<string | null> {
  const { data, error } = await createSupabaseAdminClient()
    .from("pricing_suggestions")
    .insert({
      kind: row.kind,
      unit_id: row.unitId ?? null,
      product_id: row.productId ?? null,
      trade_in_id: row.tradeInId ?? null,
      input: row.input as Json,
      output: row.output as Json,
      model: row.model,
      created_by: row.staffId,
    })
    .select("id")
    .single();
  if (error) {
    console.error("[pricing] save suggestion:", error.message);
    return null;
  }
  return data.id;
}

// ---------------------------------------------------------------------------
// Listing price
// ---------------------------------------------------------------------------

const listingSchema = z.object({
  suggested_price: z.number(),
  low: z.number(),
  high: z.number(),
  reason: z.string(),
  confidence: z.enum(["low", "medium", "high"]),
});

export interface ListingAnswer extends ListingSuggestion {
  suggestionId: string | null;
  source: "claude" | "rules";
  formula: ListingSuggestion;
}

export interface ListingInput {
  productId: string | null;
  unitId?: string;
  brand: string;
  model: string;
  colorway?: string | null;
  category: string;
  size: string | null;
  grade: ConditionGrade | null;
  retailPrice: number | null;
  marketComp: number | null;
  costBasis: number | null;
  currentPrice: number | null;
}

/** Suggested listing price range + one-line reason (Claude when set up, else the formula). */
export async function suggestListingPrice(input: ListingInput, staffId: string | null): Promise<ListingAnswer> {
  const sig = await gatherSignals({ ...input, excludeUnitId: input.unitId });
  const rule = listingRule(sig);
  let answer: ListingSuggestion = rule;
  let source: ListingAnswer["source"] = "rules";
  let model = "rules";

  const ai = await askClaude({
    system: VOICE,
    schema: listingSchema,
    maxTokens: 4000,
    effort: "low",
    content: [
      {
        type: "text",
        text:
          `Suggest a listing price for this pair.\n\nSignals (JSON):\n${JSON.stringify(signalsForPrompt(sig))}\n\n` +
          `The store's formula says $${rule.suggested} (range $${rule.low}–$${rule.high}) because: ${rule.reason}. ` +
          `Expected days to sell: ${rule.expectedDaysToSell}. Agree or adjust, and explain in one line (max 140 characters).`,
      },
    ],
  });
  if (ai) {
    const suggested = boundSuggestion(ai.data.suggested_price, rule.suggested, sig.costBasis);
    answer = {
      suggested,
      low: Math.min(suggested, round5(ai.data.low)),
      high: Math.max(suggested, round5(ai.data.high)),
      reason: ai.data.reason.slice(0, 200),
      confidence: ai.data.confidence,
      expectedDaysToSell: rule.expectedDaysToSell,
    };
    source = "claude";
    model = ai.model;
  }

  const suggestionId = await saveSuggestion({
    kind: "listing",
    unitId: input.unitId ?? null,
    productId: input.productId,
    input: signalsForPrompt(sig),
    output: { ...answer, formula: rule },
    model,
    staffId,
  });
  return { ...answer, suggestionId, source, formula: rule };
}

/** Load a unit + its product and suggest a price for it. */
export async function suggestForUnit(unitId: string, staffId: string | null): Promise<ListingAnswer | null> {
  const admin = createSupabaseAdminClient();
  const { data: unit } = await admin
    .from("units")
    .select("id, product_id, size, condition_grade, asking_price, cost_basis, market_comp")
    .eq("id", unitId)
    .maybeSingle();
  if (!unit) return null;
  const { data: product } = await admin
    .from("products")
    .select("id, brand, model, colorway, category, retail_price")
    .eq("id", unit.product_id)
    .maybeSingle();
  if (!product) return null;
  return suggestListingPrice(
    {
      productId: product.id,
      unitId: unit.id,
      brand: product.brand,
      model: product.model,
      colorway: product.colorway,
      category: product.category,
      size: unit.size,
      grade: unit.condition_grade,
      retailPrice: product.retail_price != null ? Number(product.retail_price) : null,
      marketComp: unit.market_comp != null ? Number(unit.market_comp) : null,
      costBasis: unit.cost_basis != null ? Number(unit.cost_basis) : null,
      currentPrice: Number(unit.asking_price),
    },
    staffId,
  );
}

// ---------------------------------------------------------------------------
// Trade-in offer calculator
// ---------------------------------------------------------------------------

const tradeSchema = z.object({
  predicted_sale_price: z.number(),
  expected_days_to_sell: z.number(),
  reason: z.string(),
});

export interface TradeInAnswer extends TradeInQuote {
  source: "claude" | "rules";
  matchedProduct: string | null;
  reason: string;
}

/**
 * Max offer = predicted sale price − target margin − cost of the expected
 * days on the shelf. Matches the pair to a catalog style by style code, then
 * brand + model.
 */
export async function quoteTradeIn(tradeInId: string, staffId: string | null): Promise<TradeInAnswer | { error: string }> {
  const admin = createSupabaseAdminClient();
  const { data: t } = await admin
    .from("trade_ins")
    .select("id, brand, model, style_code, size, condition_grade, item_text, product_id")
    .eq("id", tradeInId)
    .maybeSingle();
  if (!t) return { error: "Trade-in not found." };
  if (!t.brand && !t.style_code && !t.product_id) {
    return { error: "Fill in the brand and model (or style code) first, then save." };
  }

  type P = { id: string; brand: string; model: string; colorway: string | null; category: string; retail_price: number | null };
  let product: P | null = null;
  const pick = "id, brand, model, colorway, category, retail_price";
  if (t.product_id) {
    product = (await admin.from("products").select(pick).eq("id", t.product_id).maybeSingle()).data as P | null;
  }
  if (!product && t.style_code) {
    product = (await admin.from("products").select(pick).ilike("style_code", t.style_code.trim()).limit(1).maybeSingle()).data as P | null;
  }
  if (!product && t.brand && t.model) {
    product = (
      await admin
        .from("products")
        .select(pick)
        .ilike("brand", t.brand.trim())
        .ilike("model", `%${t.model.trim().replace(/[%_]/g, "")}%`)
        .limit(1)
        .maybeSingle()
    ).data as P | null;
  }

  const grade = (t.condition_grade ?? "VNDS") as ConditionGrade;
  const listing = await suggestListingPrice(
    {
      productId: product?.id ?? null,
      brand: product?.brand ?? t.brand ?? "",
      model: product?.model ?? t.model ?? t.item_text ?? "",
      colorway: product?.colorway ?? null,
      category: product?.category ?? "sneakers",
      size: t.size,
      grade,
      retailPrice: product?.retail_price != null ? Number(product.retail_price) : null,
      marketComp: null,
      costBasis: null,
      currentPrice: null,
    },
    staffId,
  );

  let predicted = listing.suggested;
  let days = listing.expectedDaysToSell;
  let reason = listing.reason;
  let source: TradeInAnswer["source"] = listing.source;

  // Without any store history the formula is a guess: say so.
  if (listing.confidence === "low") reason = `${reason} (low confidence — check comps)`;

  const ai = claudeConfigured()
    ? await askClaude({
        system: VOICE,
        schema: tradeSchema,
        maxTokens: 3000,
        effort: "low",
        content: [
          {
            type: "text",
            text:
              `A customer wants to sell us this pair: ${[t.brand, t.model, t.size ? `size ${t.size}` : null, grade].filter(Boolean).join(" ")}` +
              `${t.item_text ? ` (they wrote: "${t.item_text.slice(0, 300)}")` : ""}.\n` +
              `Our listing estimate: $${listing.suggested} (${listing.reason}), ~${listing.expectedDaysToSell} days to sell.\n` +
              `Predict the price it will actually sell for and the days to sell. One-line reason.`,
          },
        ],
      })
    : null;
  if (ai) {
    predicted = boundSuggestion(ai.data.predicted_sale_price, listing.suggested, null);
    days = Math.max(1, Math.min(180, Math.round(ai.data.expected_days_to_sell)));
    reason = ai.data.reason.slice(0, 200);
    source = "claude";
  }

  const quote = tradeInRule({ predictedSale: predicted, expectedDays: days, creditBonus: TRADE_IN_CREDIT_BONUS });
  const answer: TradeInAnswer = {
    ...quote,
    source,
    matchedProduct: product ? `${product.brand} ${product.model}${product.colorway ? ` "${product.colorway}"` : ""}` : null,
    reason,
  };
  await admin.from("trade_ins").update({ suggestion: answer as unknown as Json }).eq("id", t.id);
  await saveSuggestion({
    kind: "trade_in",
    tradeInId: t.id,
    productId: product?.id ?? null,
    input: { listing: { suggested: listing.suggested, reason: listing.reason } },
    output: answer,
    model: source === "claude" ? (ai?.model ?? "claude") : "rules",
    staffId,
  });
  return answer;
}

// ---------------------------------------------------------------------------
// Weekly stale-inventory markdown review
// ---------------------------------------------------------------------------

export interface MarkdownItem {
  unit_id: string;
  product_id: string;
  title: string;
  size: string;
  grade: string;
  days_listed: number;
  expected_days: number;
  current_price: number;
  cost: number | null;
  steps: MarkdownStep[];
  reason: string;
}

const markdownSchema = z.object({
  summary: z.string(),
  items: z.array(
    z.object({
      unit_id: z.string(),
      steps: z.array(z.object({ after_days: z.number(), price: z.number() })),
      reason: z.string(),
    }),
  ),
});

/** Monday of the week (UTC), as YYYY-MM-DD. */
export function weekOf(d = new Date()): string {
  const day = d.getUTCDay() || 7;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 1));
  return monday.toISOString().slice(0, 10);
}

/**
 * Find pairs that have sat past their expected time to sell and propose a
 * markdown schedule for each. Saved once per week (re-running replaces it).
 */
export async function runMarkdownReview(): Promise<{ weekOf: string; count: number; model: string }> {
  const admin = createSupabaseAdminClient();
  const { data: units } = await admin
    .from("units")
    .select("id, product_id, size, condition_grade, asking_price, cost_basis, acquired_at, created_at")
    .eq("status", "available")
    .limit(2000);
  const all = units ?? [];
  const productIds = [...new Set(all.map((u) => u.product_id))];
  const { data: products } = productIds.length
    ? await admin.from("products").select("id, brand, model, colorway, category, status").in("id", productIds)
    : { data: [] };
  const byId = new Map((products ?? []).map((p) => [p.id, p]));

  // One read of the last year's sales, grouped in memory.
  const { data: sold } = await admin
    .from("units")
    .select("product_id, size, condition_grade, sold_price, asking_price, sold_at, acquired_at, created_at")
    .eq("status", "sold")
    .gte("sold_at", new Date(Date.now() - 365 * DAY).toISOString())
    .limit(5000);
  const soldProducts = [...new Set((sold ?? []).map((s) => s.product_id))].filter((id) => !byId.has(id));
  const { data: soldMeta } = soldProducts.length
    ? await admin.from("products").select("id, brand, category").in("id", soldProducts)
    : { data: [] };
  const brandOf = new Map<string, string>();
  for (const p of [...(products ?? []), ...(soldMeta ?? [])]) brandOf.set(p.id, `${p.brand.toLowerCase()}|${p.category}`);

  const salesBy = { style: new Map<string, Sale[]>(), brand: new Map<string, Sale[]>() };
  for (const s of sold ?? []) {
    if (!s.sold_at) continue;
    const listed = new Date(s.acquired_at ?? s.created_at).getTime();
    const sale: Sale = {
      price: Number(s.sold_price ?? s.asking_price),
      size: s.size,
      used: isUsedGrade(s.condition_grade),
      daysToSell: Math.max(0, Math.round((new Date(s.sold_at).getTime() - listed) / DAY)),
      soldAt: s.sold_at,
    };
    salesBy.style.set(s.product_id, [...(salesBy.style.get(s.product_id) ?? []), sale]);
    const bk = brandOf.get(s.product_id);
    if (bk) salesBy.brand.set(bk, [...(salesBy.brand.get(bk) ?? []), sale]);
  }

  const stale: MarkdownItem[] = [];
  for (const u of all) {
    const p = byId.get(u.product_id);
    if (!p || p.status !== "live") continue;
    const daysListed = Math.round((Date.now() - new Date(u.acquired_at ?? u.created_at).getTime()) / DAY);
    const expected = expectedDaysToSell({
      styleSales: salesBy.style.get(u.product_id) ?? [],
      brandSales: salesBy.brand.get(`${p.brand.toLowerCase()}|${p.category}`) ?? [],
      size: u.size,
      used: isUsedGrade(u.condition_grade),
    });
    const rule = markdownRule({
      currentPrice: Number(u.asking_price),
      costBasis: u.cost_basis != null ? Number(u.cost_basis) : null,
      daysListed,
      expectedDays: expected,
    });
    if (!rule.stale) continue;
    stale.push({
      unit_id: u.id,
      product_id: u.product_id,
      title: `${p.brand} ${p.model}${p.colorway ? ` "${p.colorway}"` : ""}`,
      size: u.size,
      grade: u.condition_grade,
      days_listed: daysListed,
      expected_days: expected,
      current_price: Number(u.asking_price),
      cost: u.cost_basis != null ? Number(u.cost_basis) : null,
      steps: rule.steps,
      reason: `${daysListed}d listed vs ~${expected}d usual`,
    });
  }
  stale.sort((a, b) => b.days_listed / b.expected_days - a.days_listed / a.expected_days);
  const items = stale.slice(0, 80);

  let summary = items.length
    ? `${items.length} pair${items.length === 1 ? "" : "s"} past their usual time to sell. Median ${median(items.map((i) => i.days_listed)) ?? 0} days listed.`
    : "Nothing is overdue this week.";
  let model = "rules";

  if (items.length) {
    const ai = await askClaude({
      system: VOICE,
      schema: markdownSchema,
      maxTokens: 16000,
      effort: "medium",
      content: [
        {
          type: "text",
          text:
            `Weekly stale-inventory review. For each pair below, propose a markdown schedule (1–3 steps; after_days counted from today; ` +
            `prices rounded to $5, each step lower than the last, never below cost + 5% when cost is known) and a one-line reason. ` +
            `Pairs with people waiting or fast-selling sizes deserve gentler cuts; long-sitting odd sizes deeper ones. ` +
            `Keep the same unit_id values. Then a two-sentence summary for the owner.\n\n` +
            JSON.stringify(
              items.map((i) => ({
                unit_id: i.unit_id,
                title: i.title,
                size: i.size,
                condition: i.grade,
                days_listed: i.days_listed,
                usual_days_to_sell: i.expected_days,
                price: i.current_price,
                cost: i.cost,
                formula_steps: i.steps,
              })),
            ),
        },
      ],
    });
    if (ai) {
      const byUnit = new Map(ai.data.items.map((x) => [x.unit_id, x]));
      for (const i of items) {
        const x = byUnit.get(i.unit_id);
        if (!x || x.steps.length === 0) continue;
        const floor = i.cost != null ? round5(i.cost * 1.05) : 0;
        let prev = i.current_price;
        const steps: MarkdownStep[] = [];
        for (const s of x.steps.slice(0, 3)) {
          // Never below cost + 5%, never more than 40% off in one review.
          const price = Math.max(floor, round5(i.current_price * 0.6), round5(Math.min(s.price, prev - 5)));
          if (price >= prev) continue;
          steps.push({ afterDays: Math.max(0, Math.min(90, Math.round(s.after_days))), price });
          prev = price;
        }
        if (steps.length) {
          i.steps = steps;
          i.reason = x.reason.slice(0, 200);
        }
      }
      summary = ai.data.summary.slice(0, 600);
      model = ai.model;
    }
  }

  const week = weekOf();
  await admin
    .from("markdown_reviews")
    .upsert({ week_of: week, summary, items: items as unknown as Json, model, created_at: new Date().toISOString() }, { onConflict: "week_of" });
  return { weekOf: week, count: items.length, model };
}

// ---------------------------------------------------------------------------
// Box label photo -> listing details
// ---------------------------------------------------------------------------

const labelSchema = z.object({
  found_label: z.boolean(),
  brand: z.string().nullable(),
  model: z.string().nullable(),
  colorway: z.string().nullable(),
  style_code: z.string().nullable(),
  size: z.string().nullable(),
  upc: z.string().nullable(),
  retail_price: z.number().nullable(),
  category: z.enum(CATEGORIES).nullable(),
  description: z.string().nullable(),
});
export type LabelRead = z.infer<typeof labelSchema>;

/** Read a box label / hang tag photo into listing fields + a description draft. */
export async function readBoxLabel(
  imageBase64: string,
  mediaType: "image/jpeg" | "image/png" | "image/webp",
  staffId: string | null,
): Promise<LabelRead | { error: string }> {
  if (!claudeConfigured()) {
    return { error: "Label scanning needs a Claude API key (ANTHROPIC_API_KEY) on the server." };
  }
  const ai = await askClaude({
    system:
      "You read sneaker box labels and clothing hang tags for a resale shop's listing form. Copy codes exactly as printed. " +
      "Use null for anything not visible — never guess a style code, size or UPC. The description is 2–3 plain sentences for " +
      "the product page (silhouette, colorway, materials, notable details); no hype words, no prices, no condition claims.",
    schema: labelSchema,
    maxTokens: 3000,
    effort: "low",
    content: [
      { type: "image", source: { type: "base64", media_type: mediaType, data: imageBase64 } },
      {
        type: "text",
        text: "Read this label. Brand, model name, colorway, style code (e.g. DZ5485-612), size (as printed, US if several), UPC/EAN digits, retail price if printed, category, and a short description draft.",
      },
    ],
  });
  if (!ai) return { error: "Couldn't read the label. Try a sharper, closer photo." };
  const out: LabelRead = {
    ...ai.data,
    style_code: ai.data.style_code?.trim().slice(0, 40) ?? null,
    upc: ai.data.upc?.replace(/\D/g, "").slice(0, 14) || null,
    size: ai.data.size?.trim().slice(0, 20) ?? null,
  };
  await saveSuggestion({ kind: "label", input: { media_type: mediaType }, output: out, model: ai.model, staffId });
  return out;
}
