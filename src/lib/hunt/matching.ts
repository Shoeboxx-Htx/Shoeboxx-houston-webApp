import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteUrl } from "@/lib/env";
import { sendHuntMatch, sendHuntRenewal } from "@/lib/email/resend";
import { linkSecret } from "@/lib/customers/identity";
import { signValue, verifySigned } from "@/lib/customers/signing";
import { entryMatchesUnit } from "@/lib/hunt/rules";
import { sizesMatch } from "@/lib/sizes";
import {
  HUNT_EARLY_ACCESS_MINUTES,
  HUNT_EXPIRY_DAYS,
  HUNT_RENEWAL_NOTICE_DAYS,
  type HuntConditionPref,
} from "@/lib/constants";

export function hashHuntToken(token: string): string {
  return createHash("sha256").update(`hunt:${token}`).digest("hex");
}

/** Signed one-click links in Hunt List emails (renew / stop). */
export function huntEntryLink(action: "renew" | "stop", entryId: string): string {
  const sig = signValue(`hunt-${action}`, entryId, linkSecret());
  return `${getSiteUrl()}/hunt/manage?a=${action}&e=${entryId}&s=${sig}`;
}

export function verifyHuntEntryLink(action: string, entryId: string, sig: string | null): boolean {
  if (action !== "renew" && action !== "stop") return false;
  return verifySigned(`hunt-${action}`, entryId, sig, linkSecret());
}

function titleOf(p: { brand: string; model: string; colorway: string | null }): string {
  return p.colorway ? `${p.brand} ${p.model} "${p.colorway}"` : `${p.brand} ${p.model}`;
}

export interface MatchResult {
  matched: number;
  emailed: number;
  earlyAccessUntil: string | null;
}

/**
 * A pair was just listed: find open Hunt List entries for the same style
 * that it satisfies (size, condition, max price). If any, hide the pair from
 * the public for HUNT_EARLY_ACCESS_MINUTES and email each match a private
 * link. First to pay wins via the normal hold logic. Best-effort: never
 * throws, so listing a pair can't fail because of email.
 */
export async function matchHuntListForUnit(unitId: string): Promise<MatchResult> {
  const none: MatchResult = { matched: 0, emailed: 0, earlyAccessUntil: null };
  try {
    const admin = createSupabaseAdminClient();
    const { data: unit } = await admin
      .from("units")
      .select("id, product_id, size, condition_grade, asking_price, status")
      .eq("id", unitId)
      .maybeSingle();
    if (!unit || unit.status !== "available") return none;
    const { data: product } = await admin
      .from("products")
      .select("brand, model, colorway, status")
      .eq("id", unit.product_id)
      .maybeSingle();
    if (!product) return none;

    const { data: entries } = await admin
      .from("waitlist_entries")
      .select("id, customer_id, email, size, condition_pref, max_price, status, expires_at")
      .eq("product_id", unit.product_id)
      .eq("status", "open");
    const now = new Date();
    const matches = (entries ?? []).filter((e) => entryMatchesUnit(e, unit, now));
    if (matches.length === 0) return none;

    // Contact email per match (entry email, else the customer's).
    const customerIds = [...new Set(matches.map((m) => m.customer_id).filter((x): x is string => !!x))];
    const { data: customers } = customerIds.length
      ? await admin.from("customers").select("id, email").in("id", customerIds)
      : { data: [] as { id: string; email: string | null }[] };
    const emailOf = new Map((customers ?? []).map((c) => [c.id, c.email]));

    // Early access only makes sense for a live product.
    const live = product.status === "live";
    const until = new Date(now.getTime() + HUNT_EARLY_ACCESS_MINUTES * 60_000);
    if (live) {
      await admin.from("units").update({ early_access_until: until.toISOString() }).eq("id", unit.id);
    }

    const site = getSiteUrl();
    let emailed = 0;
    for (const m of matches) {
      const to = m.email || (m.customer_id ? emailOf.get(m.customer_id) : null);
      const token = randomBytes(24).toString("base64url");
      const { error } = await admin.from("hunt_offers").insert({
        token_hash: hashHuntToken(token),
        entry_id: m.id,
        unit_id: unit.id,
        customer_id: m.customer_id,
        expires_at: until.toISOString(),
      });
      if (error) continue;
      if (to && live) {
        const sent = await sendHuntMatch({
          to,
          productTitle: titleOf(product),
          size: unit.size,
          conditionGrade: unit.condition_grade,
          price: Number(unit.asking_price),
          url: `${site}/hunt/${token}`,
          until,
          stopUrl: huntEntryLink("stop", m.id),
        });
        if (sent) {
          emailed++;
          await admin.from("hunt_offers").update({ emailed: true }).eq("token_hash", hashHuntToken(token));
        }
      }
    }
    await admin
      .from("waitlist_entries")
      .update({ last_offered_at: now.toISOString(), notified_at: now.toISOString() })
      .in(
        "id",
        matches.map((m) => m.id),
      );
    return { matched: matches.length, emailed, earlyAccessUntil: live ? until.toISOString() : null };
  } catch (err) {
    console.error("[hunt] matching failed:", err);
    return none;
  }
}

/** The buyer got the pair they were hunting: close those entries. */
export async function closeHuntsForPurchase(
  customerId: string,
  productId: string | null,
  size: string | null,
): Promise<void> {
  if (!productId) return;
  try {
    const admin = createSupabaseAdminClient();
    const { data } = await admin
      .from("waitlist_entries")
      .select("id, size")
      .eq("customer_id", customerId)
      .eq("product_id", productId)
      .eq("status", "open");
    const ids = (data ?? []).filter((e) => !e.size || !size || sizesMatch(e.size, size)).map((e) => e.id);
    if (ids.length) await admin.from("waitlist_entries").update({ status: "fulfilled" }).in("id", ids);
  } catch (err) {
    console.error("[hunt] close after purchase failed:", err);
  }
}

export interface LiveOffer {
  offerId: string;
  tokenHash: string;
  expiresAt: string;
  expired: boolean;
  unitId: string;
  productId: string;
}

/** Resolve a private early-access link. Marks it opened. */
export async function loadOffer(token: string): Promise<LiveOffer | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const admin = createSupabaseAdminClient();
  const tokenHash = hashHuntToken(token);
  const { data: offer } = await admin
    .from("hunt_offers")
    .select("id, unit_id, expires_at, opened_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (!offer) return null;
  const { data: unit } = await admin.from("units").select("product_id").eq("id", offer.unit_id).maybeSingle();
  if (!unit) return null;
  if (!offer.opened_at) {
    await admin.from("hunt_offers").update({ opened_at: new Date().toISOString() }).eq("id", offer.id);
  }
  return {
    offerId: offer.id,
    tokenHash,
    expiresAt: offer.expires_at,
    expired: new Date(offer.expires_at) <= new Date(),
    unitId: offer.unit_id,
    productId: unit.product_id,
  };
}

/** Does this token unlock this pair right now? (for shipping quotes / checkout) */
export async function offerUnlocks(token: string | undefined | null, unitId: string): Promise<string | null> {
  if (!token) return null;
  const offer = await loadOffer(token);
  return offer && !offer.expired && offer.unitId === unitId ? offer.tokenHash : null;
}

/** After an online sale bought through a link: credit the offer, close the entry. */
export async function recordOfferPurchase(offerTokenHash: string, orderId: string): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    const { data: offer } = await admin
      .from("hunt_offers")
      .update({ order_id: orderId })
      .eq("token_hash", offerTokenHash)
      .select("entry_id")
      .maybeSingle();
    if (offer) await admin.from("waitlist_entries").update({ status: "fulfilled" }).eq("id", offer.entry_id);
  } catch (err) {
    console.error("[hunt] record offer purchase failed:", err);
  }
}

/**
 * Daily: expire entries past their date and send a renewal email a week
 * before. Returns counts for the cron log.
 */
export async function runHuntMaintenance(): Promise<{ expired: number; renewalsSent: number }> {
  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();
  const { data: expired } = await admin
    .from("waitlist_entries")
    .update({ status: "expired" })
    .eq("status", "open")
    .lt("expires_at", nowIso)
    .select("id");

  const soon = new Date(Date.now() + HUNT_RENEWAL_NOTICE_DAYS * 86_400_000).toISOString();
  const { data: due } = await admin
    .from("waitlist_entries")
    .select("id, email, customer_id, product_id, size")
    .eq("status", "open")
    .is("renewal_sent_at", null)
    .lt("expires_at", soon)
    .limit(200);

  let renewalsSent = 0;
  for (const e of due ?? []) {
    let to = e.email;
    if (!to && e.customer_id) {
      const { data: c } = await admin.from("customers").select("email").eq("id", e.customer_id).maybeSingle();
      to = c?.email ?? null;
    }
    const { data: p } = e.product_id
      ? await admin.from("products").select("brand, model, colorway").eq("id", e.product_id).maybeSingle()
      : { data: null };
    if (to && p) {
      const sent = await sendHuntRenewal({
        to,
        productTitle: titleOf(p),
        size: e.size,
        renewUrl: huntEntryLink("renew", e.id),
        stopUrl: huntEntryLink("stop", e.id),
      });
      if (sent) renewalsSent++;
    }
    // Mark even if unsendable so we don't retry forever; it simply expires.
    await admin.from("waitlist_entries").update({ renewal_sent_at: nowIso }).eq("id", e.id);
  }
  return { expired: expired?.length ?? 0, renewalsSent };
}

export function newExpiry(): string {
  return new Date(Date.now() + HUNT_EXPIRY_DAYS * 86_400_000).toISOString();
}

export interface JoinInput {
  customerId: string;
  email: string | null;
  productId: string | null;
  query: string | null;
  size: string | null;
  conditionPref: HuntConditionPref;
  maxPrice: number | null;
  source: "product_page" | "sold_page" | "search" | "swipe" | "account" | "manual";
}

/**
 * Add (or refresh) a Hunt List entry. Joining the same style + size again
 * updates the existing open entry and renews it for 90 days.
 */
export async function upsertHuntEntry(j: JoinInput): Promise<{ id: string; updated: boolean } | null> {
  const admin = createSupabaseAdminClient();
  if (j.productId) {
    const { data: open } = await admin
      .from("waitlist_entries")
      .select("id, size")
      .eq("customer_id", j.customerId)
      .eq("product_id", j.productId)
      .eq("status", "open");
    const existing = (open ?? []).find((e) => (e.size ?? "") === (j.size ?? ""));
    if (existing) {
      await admin
        .from("waitlist_entries")
        .update({
          condition_pref: j.conditionPref,
          max_price: j.maxPrice,
          expires_at: newExpiry(),
          renewal_sent_at: null,
        })
        .eq("id", existing.id);
      return { id: existing.id, updated: true };
    }
  }
  const { data, error } = await admin
    .from("waitlist_entries")
    .insert({
      customer_id: j.customerId,
      email: j.email,
      product_id: j.productId,
      query: j.productId ? null : j.query,
      size: j.size,
      condition_pref: j.conditionPref,
      max_price: j.maxPrice,
      source: j.source,
      status: "open",
      expires_at: newExpiry(),
    })
    .select("id")
    .maybeSingle();
  if (error || !data) {
    console.error("[hunt] insert failed:", error?.message);
    return null;
  }
  return { id: data.id, updated: false };
}
