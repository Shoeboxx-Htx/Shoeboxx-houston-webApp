import "server-only";
import { getShopSettings } from "@/lib/shop-settings";
import { shopAddressLine } from "@/lib/shop";
import { escapeHtml, shell, tryGetResend } from "@/lib/email/resend";

function usd(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

const button = (href: string, label: string) =>
  `<a href="${escapeHtml(href)}" style="display:inline-block;margin-top:12px;background:#c9a24b;color:#0a0a0a;text-decoration:none;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:12px 22px;border-radius:6px;">${escapeHtml(label)}</a>`;

/** The store's offer on a trade-in, with the private link. Never throws. */
export async function sendTradeOffer(p: {
  to: string;
  name: string;
  item: string;
  cash: number | null;
  credit: number | null;
  note: string | null;
  url: string;
  expiresAt: string | null;
}): Promise<boolean> {
  const cfg = await tryGetResend();
  if (!cfg) {
    console.warn("[email] Resend not configured — skipping trade-in offer email");
    return false;
  }
  const shop = await getShopSettings();
  const address = shopAddressLine(shop);
  const lines = [
    p.credit != null
      ? `<p style="margin:6px 0;font-size:18px;"><strong style="color:#c9a24b;">${usd(p.credit)}</strong> in store credit</p>`
      : "",
    p.cash != null ? `<p style="margin:6px 0;font-size:16px;">${usd(p.cash)} cash</p>` : "",
  ].join("");
  try {
    const { error } = await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: shop.email,
      to: p.to,
      subject: `Our offer for your ${p.item}`.slice(0, 120),
      html: shell(`
        <h1 style="font-size:20px;margin:0 0 8px;">Here's our offer</h1>
        <p style="color:#c9c9c9;line-height:1.6;">Hey ${escapeHtml(p.name)}, thanks for sending us your ${escapeHtml(p.item)}. Based on the photos and details, we can do:</p>
        ${lines}
        ${p.note ? `<p style="color:#c9c9c9;line-height:1.6;margin-top:12px;">${escapeHtml(p.note)}</p>` : ""}
        ${button(p.url, "See the offer")}
        <p style="color:#8a8a8a;font-size:13px;line-height:1.6;margin-top:20px;">
          Pick cash or credit on the page, then drop the pair off at the store${address ? ` (${escapeHtml(address)})` : ""}.
          The final number is confirmed when we see the pair in person.
          ${p.expiresAt ? `This offer is good until ${new Date(p.expiresAt).toLocaleDateString("en-US", { timeZone: shop.timezone, month: "long", day: "numeric" })}.` : ""}
        </p>
      `),
    });
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("[email] failed to send trade-in offer:", err);
    return false;
  }
}

/** Tell the shop a customer accepted (or declined) an offer. Never throws. */
export async function sendTradeAnswerAlert(p: {
  name: string;
  item: string;
  answer: "cash" | "credit" | "declined";
  amount: number | null;
  adminUrl: string;
}): Promise<boolean> {
  const cfg = await tryGetResend();
  if (!cfg) return false;
  const shop = await getShopSettings();
  const to = (process.env.INQUIRY_NOTIFY_EMAIL || shop.email).split(",").map((e) => e.trim()).filter(Boolean);
  const what =
    p.answer === "declined"
      ? "declined your offer"
      : `accepted ${p.answer === "credit" ? "store credit" : "cash"}${p.amount != null ? ` (${usd(p.amount)})` : ""}`;
  try {
    const { error } = await cfg.resend.emails.send({
      from: cfg.from,
      to,
      subject: `Trade-in: ${p.name} ${what}`.slice(0, 120),
      html: shell(`
        <p style="color:#c9c9c9;line-height:1.6;">${escapeHtml(p.name)} ${escapeHtml(what)} for their ${escapeHtml(p.item)}.</p>
        ${p.answer !== "declined" ? `<p style="color:#c9c9c9;line-height:1.6;">They'll drop it off at ${escapeHtml(shop.name)}. Check the pair, then tap “Received” on the trade-in.</p>` : ""}
        ${button(p.adminUrl, "Open trade-ins")}
      `),
    });
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("[email] failed to send trade answer alert:", err);
    return false;
  }
}
