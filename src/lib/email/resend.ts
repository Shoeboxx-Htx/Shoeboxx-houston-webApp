import "server-only";
import { Resend } from "resend";
import { getResendEnv } from "@/lib/env";
import { BRAND } from "@/lib/constants";

function tryGetResend(): { resend: Resend; from: string } | null {
  try {
    const { RESEND_API_KEY, RESEND_FROM_EMAIL } = getResendEnv();
    return { resend: new Resend(RESEND_API_KEY), from: RESEND_FROM_EMAIL };
  } catch {
    return null; // not configured yet — callers treat email as best-effort
  }
}

function usd(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

export interface OrderConfirmation {
  to: string;
  productTitle: string;
  size: string;
  conditionGrade: string;
  amount: number;
  orderId: string;
}

/** Send an order confirmation. Never throws — returns whether it sent. */
export async function sendOrderConfirmation(o: OrderConfirmation): Promise<boolean> {
  const cfg = tryGetResend();
  if (!cfg) {
    console.warn(`[email] Resend not configured — skipping confirmation for order ${o.orderId}`);
    return false;
  }
  try {
    await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: BRAND.email,
      to: o.to,
      subject: `Order confirmed — ${o.productTitle}`,
      html: confirmationHtml(o),
    });
    return true;
  } catch (err) {
    console.error(`[email] failed to send confirmation for order ${o.orderId}:`, err);
    return false;
  }
}

/** Waitlist "it's back" alert. Never throws — returns whether it sent. */
export async function sendBackInStock(params: {
  to: string;
  productTitle: string;
  size: string | null;
  url: string;
}): Promise<boolean> {
  const cfg = tryGetResend();
  if (!cfg) return false;
  try {
    await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: BRAND.email,
      to: params.to,
      subject: `It's back — ${params.productTitle}`,
      html: backInStockHtml(params),
    });
    return true;
  } catch (err) {
    console.error("[email] failed to send back-in-stock:", err);
    return false;
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Send a campaign to many recipients (batched, up to 100/call). Best-effort:
 * returns how many were accepted vs failed. Delivery to non-owner addresses
 * requires a verified sending domain.
 */
export async function sendCampaign(params: {
  recipients: string[];
  subject: string;
  body: string;
}): Promise<{ sent: number; failed: number }> {
  const cfg = tryGetResend();
  if (!cfg) return { sent: 0, failed: params.recipients.length };

  const bodyHtml = escapeHtml(params.body)
    .split(/\n{2,}/)
    .map((p) => `<p style="color:#c9c9c9;line-height:1.6;">${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
  const html = shell(
    `<h1 style="font-size:20px;margin:0 0 12px;">${escapeHtml(params.subject)}</h1>${bodyHtml}`,
  );

  let sent = 0;
  let failed = 0;
  for (let i = 0; i < params.recipients.length; i += 100) {
    const chunk = params.recipients.slice(i, i + 100);
    try {
      const { error } = await cfg.resend.batch.send(
        chunk.map((to) => ({
          from: cfg.from,
          replyTo: BRAND.email,
          to,
          subject: params.subject,
          html,
        })),
      );
      if (error) failed += chunk.length;
      else sent += chunk.length;
    } catch {
      failed += chunk.length;
    }
  }
  return { sent, failed };
}

function shell(inner: string) {
  return `<!doctype html><html><body style="margin:0;background:#0a0a0a;color:#f5f3ef;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:520px;margin:0 auto;padding:32px 24px;">
    <div style="font-size:26px;font-weight:800;letter-spacing:1px;text-transform:uppercase;">
      Shoe<span style="color:#c9a24b;">boxx</span>
      <span style="display:block;font-size:10px;letter-spacing:6px;color:#9a9a9a;">Houston</span>
    </div>
    <div style="height:1px;background:#2a2a2a;margin:20px 0;"></div>
    ${inner}
    <div style="height:1px;background:#2a2a2a;margin:24px 0;"></div>
    <p style="font-size:12px;color:#8a8a8a;">${BRAND.name} · ${BRAND.city} · ${BRAND.instagramHandle}</p>
  </div></body></html>`;
}

function confirmationHtml(o: OrderConfirmation) {
  return shell(`
    <h1 style="font-size:20px;margin:0 0 8px;">You copped it. 🔥</h1>
    <p style="color:#c9c9c9;line-height:1.6;">Your order is confirmed and we're getting it boxed up. Because our inventory is one-of-one, this pair is now yours.</p>
    <table style="width:100%;margin-top:16px;border-collapse:collapse;">
      <tr><td style="padding:6px 0;color:#9a9a9a;">Item</td><td style="padding:6px 0;text-align:right;">${o.productTitle}</td></tr>
      <tr><td style="padding:6px 0;color:#9a9a9a;">Size / Condition</td><td style="padding:6px 0;text-align:right;">${o.size} · ${o.conditionGrade}</td></tr>
      <tr><td style="padding:6px 0;color:#9a9a9a;">Total</td><td style="padding:6px 0;text-align:right;color:#c9a24b;font-weight:700;">${usd(o.amount)}</td></tr>
      <tr><td style="padding:6px 0;color:#9a9a9a;">Order</td><td style="padding:6px 0;text-align:right;font-family:monospace;font-size:12px;">${o.orderId}</td></tr>
    </table>
    <p style="color:#c9c9c9;line-height:1.6;margin-top:16px;">We'll follow up with shipping details shortly. Questions? Just reply or hit us on Instagram.</p>
    <p style="color:#8a8a8a;font-size:12px;line-height:1.6;margin-top:16px;text-transform:uppercase;letter-spacing:1px;">All sales are final — no refunds or returns.</p>
  `);
}

export interface InquiryConfirmation {
  to: string;
  name: string;
  kind: "sell" | "trade" | "contact";
}

/** Confirm we received a customer inquiry (sell/trade offer or contact). */
export async function sendInquiryConfirmation(o: InquiryConfirmation): Promise<boolean> {
  const cfg = tryGetResend();
  if (!cfg) return false;
  const subject =
    o.kind === "contact" ? "We got your message" : "We got your offer";
  const lead =
    o.kind === "contact"
      ? "Thanks for reaching out — we've got your message and we'll get back to you shortly."
      : "Thanks for the offer. We'll review the details and reach out with a number.";
  try {
    await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: BRAND.email,
      to: o.to,
      subject,
      html: shell(`
        <h1 style="font-size:20px;margin:0 0 8px;">${subject}. ✅</h1>
        <p style="color:#c9c9c9;line-height:1.6;">Hey ${o.name}, ${lead}</p>
        <p style="color:#c9c9c9;line-height:1.6;margin-top:12px;">In the meantime, the fastest way to reach us is a DM on Instagram.</p>
      `),
    });
    return true;
  } catch (err) {
    console.error("[email] failed to send inquiry confirmation:", err);
    return false;
  }
}

function backInStockHtml(p: { productTitle: string; size: string | null; url: string }) {
  return shell(`
    <h1 style="font-size:20px;margin:0 0 8px;">It's back. 👀</h1>
    <p style="color:#c9c9c9;line-height:1.6;">A pair you were watching just landed${p.size ? ` in size <b>${p.size}</b>` : ""}:</p>
    <p style="font-size:18px;font-weight:700;margin:12px 0;">${p.productTitle}</p>
    <p style="color:#c9c9c9;line-height:1.6;">It's one pair, first come first served. Move fast.</p>
    <a href="${p.url}" style="display:inline-block;margin-top:12px;background:#c9a24b;color:#0a0a0a;text-decoration:none;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:12px 22px;border-radius:6px;">View it now</a>
  `);
}
