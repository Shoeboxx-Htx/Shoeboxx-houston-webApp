import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCatalog } from "@/lib/queries/products";
import { loadTasteData } from "@/lib/personalize/signals";
import { planPersonalEmail, type EmailPlan, type HistoryLike } from "@/lib/personalize/plan";
import { cleanSizeList } from "@/lib/sizes";
import { escapeHtml, shell, tryGetResend, usd } from "@/lib/email/resend";
import { getPostalAddress, unsubscribeOneClickUrl, unsubscribePageUrl } from "@/lib/email/unsubscribe";
import { getSiteUrl } from "@/lib/env";
import { firstImage } from "@/lib/images";
import { productTitle } from "@/lib/domain/product";
import { getShopSettings } from "@/lib/shop-settings";
import { effectiveGapDays } from "@/lib/personalize/plan";

export interface PersonalRunResult {
  skipped?: string;
  considered: number;
  scheduled: number;
  failed: number;
  byKind: Record<string, number>;
}

/** Who can get a personal email: opted in to marketing + at least one alert. */
const MAX_CUSTOMERS_PER_RUN = 1500;

/**
 * Daily job (from the cron route): plans and schedules personal emails.
 * OFF unless the owner turns on "Automatic emails" in Admin > Settings, and
 * then at most one per customer every N days (owner setting, default 14).
 * Each one is handed to Resend with `scheduledAt` set to the hour the
 * customer chose (or a fixed default), so a daily cron still delivers at a
 * sensible time. Never sends without consent, an unsubscribe link and the
 * postal address (CAN-SPAM).
 */
export async function runPersonalEmails(now: Date = new Date()): Promise<PersonalRunResult> {
  const result: PersonalRunResult = { considered: 0, scheduled: 0, failed: 0, byKind: {} };
  const shop = await getShopSettings();
  if (!shop.autoEmailsEnabled) return { ...result, skipped: "Automatic emails are off in Settings" };
  const gapDays = effectiveGapDays(shop.emailGapDays);
  const postal = getPostalAddress(shop);
  if (!postal) return { ...result, skipped: "No store address in Settings" };
  const cfg = await tryGetResend();
  if (!cfg) return { ...result, skipped: "Resend not configured" };

  const admin = createSupabaseAdminClient();
  const { data: customers, error } = await admin
    .from("customers")
    .select("id, email, full_name, shoe_sizes, apparel_sizes, alert_new_in_size, alert_price_drops, preferred_send_hour")
    .eq("email_opt_in", true)
    .not("email", "is", null)
    .or("alert_new_in_size.eq.true,alert_price_drops.eq.true")
    .limit(MAX_CUSTOMERS_PER_RUN);
  if (error) throw new Error(`personal emails: ${error.message}`);
  const list = (customers ?? []).filter((c) => c.email && (c.shoe_sizes.length || c.apparel_sizes.length));
  if (!list.length) return result;

  const ids = list.map((c) => c.id);
  // History far enough back to enforce the gap (max 90 days).
  const sinceGap = new Date(+now - (gapDays + 1) * 86_400_000).toISOString();
  const since2 = new Date(+now - 2 * 86_400_000).toISOString();
  const [suppressedRes, historyRes, dropsRes, catalog, huntRes] = await Promise.all([
    admin.from("email_suppressions").select("email"),
    admin.from("personal_emails").select("customer_id, kind, created_at, unit_ids").in("customer_id", ids).gte("created_at", sinceGap),
    admin.from("price_drops").select("unit_id, product_id, old_price, new_price, created_at").gte("created_at", since2),
    getCatalog(),
    admin.from("waitlist_entries").select("customer_id, product_id").in("customer_id", ids).eq("status", "open"),
  ]);
  if (suppressedRes.error) return { ...result, skipped: "Could not read the unsubscribe list" };
  const suppressed = new Set((suppressedRes.data ?? []).map((r) => r.email.toLowerCase()));
  const history = new Map<string, HistoryLike[]>();
  for (const h of historyRes.data ?? []) {
    const arr = history.get(h.customer_id) ?? [];
    arr.push(h);
    history.set(h.customer_id, arr);
  }
  const hunting = new Map<string, Set<string>>();
  for (const h of huntRes.data ?? []) {
    if (!h.customer_id || !h.product_id) continue;
    const set = hunting.get(h.customer_id) ?? new Set<string>();
    set.add(h.product_id);
    hunting.set(h.customer_id, set);
  }
  const drops = (dropsRes.data ?? []).map((d) => ({ ...d, old_price: Number(d.old_price), new_price: Number(d.new_price) }));

  for (const c of list) {
    const email = c.email!.toLowerCase();
    if (suppressed.has(email)) continue;
    result.considered++;
    const data = await loadTasteData({ customerId: c.id }, admin);
    const plan = planPersonalEmail({
      now,
      customer: {
        id: c.id,
        alertNewInSize: c.alert_new_in_size,
        alertPriceDrops: c.alert_price_drops,
        preferredSendHour: c.preferred_send_hour,
      },
      taste: { sizes: [...new Set([...cleanSizeList(c.shoe_sizes), ...cleanSizeList(c.apparel_sizes)])], taste: data?.taste ?? null },
      interestedIn: new Set([...(data?.interestedIn ?? []), ...(hunting.get(c.id) ?? [])]),
      gapDays,
      catalog,
      drops,
      history: history.get(c.id) ?? [],
    });
    if (!plan) continue;

    const msg = buildPersonalEmail(plan, { email, name: c.full_name, postal, shopName: shop.name });
    try {
      const { data: sent, error: sendErr } = await cfg.resend.emails.send({
        from: cfg.from,
        replyTo: shop.email,
        to: email,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        headers: {
          "List-Unsubscribe": `<${unsubscribeOneClickUrl(email)}>, <mailto:${shop.email}?subject=Unsubscribe>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
        // Resend holds it until then; "now or earlier" sends right away.
        ...(+plan.sendAt > +now + 60_000 ? { scheduledAt: plan.sendAt.toISOString() } : {}),
      });
      if (sendErr) throw new Error(sendErr.message);
      await admin.from("personal_emails").insert({
        customer_id: c.id,
        kind: plan.kind,
        scheduled_for: plan.sendAt.toISOString(),
        unit_ids: plan.items.flatMap((i) => i.unitIds),
        provider_id: sent?.id ?? null,
      });
      result.scheduled++;
      result.byKind[plan.kind] = (result.byKind[plan.kind] ?? 0) + 1;
    } catch (err) {
      result.failed++;
      console.warn(`[personal-email] ${plan.kind} for ${c.id} failed:`, err);
    }
  }
  return result;
}

export function buildPersonalEmail(
  plan: EmailPlan,
  to: { email: string; name: string | null; postal: string; shopName: string },
): { subject: string; html: string; text: string } {
  const site = getSiteUrl();
  const first = to.name?.trim().split(/\s+/)[0];
  const campaign = plan.kind === "price_drop" ? "markdown" : "new_in_size";
  const link = (slug: string) => `${site}/product/${encodeURIComponent(slug)}?utm_source=email&utm_medium=personal&utm_campaign=${campaign}`;

  const subject =
    plan.kind === "price_drop"
      ? plan.items.length === 1
        ? `Marked down: ${productTitle(plan.items[0].product)}`
        : `Store markdowns on ${plan.items.length} pairs in your size`
      : plan.items.length === 1
        ? `New in your size: ${productTitle(plan.items[0].product)}`
        : `${plan.items.length} new pairs in your size`;

  const lead =
    plan.kind === "price_drop"
      ? "We marked these down in the store. Same price for everyone, online and at the counter:"
      : "A few new pairs came in, in your size:";
  const why =
    plan.kind === "price_drop"
      ? "You're getting this because you turned on markdown alerts for pairs you liked or are hunting."
      : "You're getting this because you turned on new-in-your-size emails. We send these rarely.";

  const cards = plan.items
    .map((i) => {
      const img = firstImage(i.product.hero_images);
      const price =
        i.wasPrice && i.wasPrice > i.price
          ? `<span style="color:#8a8a8a;text-decoration:line-through;">${usd(i.wasPrice)}</span> <b style="color:#c9a24b;">${usd(i.price)}</b>`
          : `<b style="color:#c9a24b;">${usd(i.price)}</b>`;
      return `<a href="${escapeHtml(link(i.product.slug))}" style="display:block;text-decoration:none;color:#f5f3ef;border:1px solid #2a2a2a;border-radius:8px;padding:12px;margin:0 0 10px;">
        ${img ? `<img src="${escapeHtml(img)}" alt="" width="120" style="float:right;width:120px;height:auto;border-radius:6px;margin-left:12px;">` : ""}
        <div style="font-weight:700;font-size:15px;">${escapeHtml(productTitle(i.product))}</div>
        <div style="color:#9a9a9a;font-size:13px;margin:4px 0;">Size ${escapeHtml(i.sizes.join(", "))}</div>
        <div style="font-size:15px;">${price}</div>
        <div style="clear:both;"></div>
      </a>`;
    })
    .join("");

  const prefs = `${site}/account#personalization`;
  const unsub = unsubscribePageUrl(to.email);
  const footer = `
    <p style="font-size:12px;color:#8a8a8a;line-height:1.6;margin-top:16px;">
      ${escapeHtml(why)}
      <a href="${escapeHtml(prefs)}" style="color:#c9a24b;">Change alerts</a> ·
      <a href="${escapeHtml(unsub)}" style="color:#c9a24b;">Unsubscribe</a><br>
      ${escapeHtml(to.shopName)} · ${escapeHtml(to.postal)}
    </p>`;

  const html = shell(
    `<h1 style="font-size:20px;margin:0 0 8px;">${first ? `${escapeHtml(first)}, ` : ""}${plan.kind === "price_drop" ? "markdowns in your size" : "new in your size"}</h1>
     <p style="color:#c9c9c9;line-height:1.6;">${escapeHtml(lead)}</p>
     ${cards}
     <p style="color:#8a8a8a;font-size:13px;line-height:1.6;">Every pair is one of one. Pick up in store for the fastest handoff.</p>`,
    footer,
  );
  const text = [
    subject,
    "",
    lead,
    "",
    ...plan.items.map(
      (i) => `${productTitle(i.product)} · size ${i.sizes.join(", ")} · ${i.wasPrice && i.wasPrice > i.price ? `was ${usd(i.wasPrice)}, now ` : ""}${usd(i.price)}\n${link(i.product.slug)}`,
    ),
    "",
    "—",
    why,
    `Change alerts: ${prefs}`,
    `Unsubscribe: ${unsub}`,
    `${to.shopName} · ${to.postal}`,
  ].join("\n");
  return { subject, html, text };
}
