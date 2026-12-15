"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { refreshCaches, requireStaffPermission } from "@/lib/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CATEGORIES, CONDITION_GRADES } from "@/lib/constants";
import {
  quoteTradeIn,
  readBoxLabel,
  runMarkdownReview,
  suggestForUnit,
  suggestListingPrice,
  type LabelRead,
  type ListingAnswer,
  type TradeInAnswer,
} from "@/lib/pricing/engine";
import { allowPerHour } from "@/lib/rate-limit";

type Fail = { ok: false; message: string };
const uuid = z.string().uuid();

async function staff(perm: "view_financials" | "manage_inventory" | "manage_credit") {
  const supabase = await requireStaffPermission(perm);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

/** Listing suggestions use cost and sold prices, so they need view_financials. */
export async function suggestUnitPriceAction(unitId: string): Promise<({ ok: true } & ListingAnswer) | Fail> {
  if (!uuid.safeParse(unitId).success) return { ok: false, message: "Invalid unit." };
  const by = await staff("view_financials");
  if (!(await allowPerHour("pricing_ai", 200))) return { ok: false, message: "Too many requests — try again soon." };
  const res = await suggestForUnit(unitId, by);
  return res ? { ok: true, ...res } : { ok: false, message: "Unit not found." };
}

const draftSchema = z.object({
  productId: uuid.optional(),
  brand: z.string().trim().min(1, "Enter the brand first.").max(60),
  model: z.string().trim().min(1, "Enter the model first.").max(120),
  colorway: z.string().trim().max(120).optional(),
  category: z.enum(CATEGORIES),
  size: z.string().trim().max(20).optional(),
  grade: z.enum(CONDITION_GRADES),
  retailPrice: z.coerce.number().positive().max(100_000).optional(),
  marketComp: z.coerce.number().positive().max(1_000_000).optional(),
  costBasis: z.coerce.number().positive().max(1_000_000).optional(),
});

/** Price suggestion while adding a new listing (no unit saved yet). */
export async function suggestDraftPriceAction(input: unknown): Promise<({ ok: true } & ListingAnswer) | Fail> {
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const by = await staff("view_financials");
  if (!(await allowPerHour("pricing_ai", 200))) return { ok: false, message: "Too many requests — try again soon." };
  const d = parsed.data;

  // Match an existing style so its sales history counts.
  let productId = d.productId ?? null;
  if (!productId) {
    const { data } = await createSupabaseAdminClient()
      .from("products")
      .select("id")
      .ilike("brand", d.brand)
      .ilike("model", d.model.replace(/[%_]/g, ""))
      .limit(1)
      .maybeSingle();
    productId = data?.id ?? null;
  }
  const res = await suggestListingPrice(
    {
      productId,
      brand: d.brand,
      model: d.model,
      colorway: d.colorway ?? null,
      category: d.category,
      size: d.size || null,
      grade: d.grade,
      retailPrice: d.retailPrice ?? null,
      marketComp: d.marketComp ?? null,
      costBasis: d.costBasis ?? null,
      currentPrice: null,
    },
    by,
  );
  return { ok: true, ...res };
}

const applySchema = z.object({
  unitId: uuid,
  price: z.coerce.number().positive().max(1_000_000),
  source: z.enum(["markdown", "ai"]),
  suggestionId: uuid.optional(),
});

/** Set a unit's price from a suggestion or markdown step (logged with its source). */
export async function applyUnitPriceAction(input: unknown): Promise<{ ok: true } | Fail> {
  const parsed = applySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid price." };
  const by = await staff("manage_inventory");
  const admin = createSupabaseAdminClient();
  const { data: ok, error } = await admin.rpc("set_unit_price", {
    p_unit_id: parsed.data.unitId,
    p_price: parsed.data.price,
    p_source: parsed.data.source,
    p_staff_id: by,
  });
  if (error || !ok) return { ok: false, message: "Couldn't update the price (is the pair still for sale?)." };
  if (parsed.data.suggestionId) {
    await admin
      .from("pricing_suggestions")
      .update({ applied: true, applied_at: new Date().toISOString() })
      .eq("id", parsed.data.suggestionId);
  }
  refreshCaches();
  revalidatePath("/admin/pricing");
  return { ok: true };
}

/** The owner's resale-market comp for a unit (StockX/GOAT, typed in). */
export async function setMarketCompAction(input: unknown): Promise<{ ok: true } | Fail> {
  const parsed = z
    .object({ unitId: uuid, comp: z.coerce.number().min(0).max(1_000_000).nullable() })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid amount." };
  await staff("manage_inventory");
  const { error } = await createSupabaseAdminClient()
    .from("units")
    .update({ market_comp: parsed.data.comp && parsed.data.comp > 0 ? parsed.data.comp : null })
    .eq("id", parsed.data.unitId);
  if (error) return { ok: false, message: "Couldn't save." };
  return { ok: true };
}

export async function runMarkdownReviewAction(): Promise<{ ok: true; count: number } | Fail> {
  await staff("view_financials");
  if (!(await allowPerHour("markdown_review", 10))) return { ok: false, message: "Ran recently — try again later." };
  try {
    const res = await runMarkdownReview();
    revalidatePath("/admin/pricing");
    return { ok: true, count: res.count };
  } catch (err) {
    console.error("[pricing] markdown review failed:", err);
    return { ok: false, message: "The review failed. Try again." };
  }
}

/** Trade-in offer calculator. */
export async function quoteTradeInAction(tradeInId: string): Promise<({ ok: true } & TradeInAnswer) | Fail> {
  if (!uuid.safeParse(tradeInId).success) return { ok: false, message: "Invalid trade-in." };
  const by = await staff("manage_credit");
  if (!(await allowPerHour("pricing_ai", 200))) return { ok: false, message: "Too many requests — try again soon." };
  const res = await quoteTradeIn(tradeInId, by);
  if ("error" in res) return { ok: false, message: res.error };
  revalidatePath("/admin/trade-ins");
  return { ok: true, ...res };
}

const labelInput = z.object({
  // A downscaled JPEG from the browser (well under the 1 MB action limit).
  data: z.string().min(100).max(900_000).regex(/^[A-Za-z0-9+/=]+$/),
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
});

/** Box label / hang tag photo -> brand, model, style code, size, UPC, description draft. */
export async function readLabelAction(input: unknown): Promise<({ ok: true } & LabelRead) | Fail> {
  const parsed = labelInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "That photo couldn't be read. Try again." };
  const by = await staff("manage_inventory");
  if (!(await allowPerHour("label_scan", 120))) return { ok: false, message: "Too many scans — try again soon." };
  const res = await readBoxLabel(parsed.data.data, parsed.data.mediaType, by);
  if ("error" in res) return { ok: false, message: res.error };
  return { ok: true, ...res };
}
