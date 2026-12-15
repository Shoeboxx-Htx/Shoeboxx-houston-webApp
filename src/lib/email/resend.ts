import "server-only";
import { Resend } from "resend";
import { getResendEnv } from "@/lib/env";
import { getShopSettings } from "@/lib/shop-settings";
import { DEFAULT_SHOP, shopPickupPlace, type ShopSettings } from "@/lib/shop";
import { unsubscribeOneClickUrl, unsubscribePageUrl } from "@/lib/email/unsubscribe";
import { getSiteUrl } from "@/lib/env";

/**
 * The shop's name/contact/address for email copy. Refreshed (cached read) at
 * the start of every send via tryGetResend(); every send has the same shop.
 */
let shop: ShopSettings = DEFAULT_SHOP;

export async function tryGetResend(): Promise<{ resend: Resend; from: string } | null> {
  try {
    shop = await getShopSettings();
  } catch {
    /* keep the last known settings */
  }
  try {
    const { RESEND_API_KEY, RESEND_FROM_EMAIL } = getResendEnv();
    return { resend: new Resend(RESEND_API_KEY), from: RESEND_FROM_EMAIL };
  } catch {
    return null; // not configured yet — callers treat email as best-effort
  }
}

export function usd(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

export interface OrderConfirmation {
  to: string;
  productTitle: string;
  size: string;
  conditionGrade: string;
  amount: number;
  orderId: string;
  /** Pickup orders get pickup instructions instead of shipping copy. */
  fulfillment?: "ship" | "pickup";
  /** Pickup orders: the token in their pickup QR (0022). */
  pickupToken?: string | null;
}

/** Send an order confirmation. Never throws — returns whether it sent. */
export async function sendOrderConfirmation(o: OrderConfirmation): Promise<boolean> {
  const cfg = await tryGetResend();
  if (!cfg) {
    console.warn(`[email] Resend not configured — skipping confirmation for order ${o.orderId}`);
    return false;
  }
  try {
    await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: shop.email,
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
  const cfg = await tryGetResend();
  if (!cfg) return false;
  try {
    await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: shop.email,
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

export function escapeHtml(s: string): string {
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
  /** CAN-SPAM: physical postal address shown in every campaign footer. */
  postalAddress: string;
}): Promise<{ sent: number; failed: number }> {
  const cfg = await tryGetResend();
  if (!cfg) return { sent: 0, failed: params.recipients.length };

  const bodyHtml = escapeHtml(params.body)
    .split(/\n{2,}/)
    .map((p) => `<p style="color:#c9c9c9;line-height:1.6;">${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
  const content = `<h1 style="font-size:20px;margin:0 0 12px;">${escapeHtml(params.subject)}</h1>${bodyHtml}`;
  const address = escapeHtml(params.postalAddress);

  // Per recipient: their own signed unsubscribe link + one-click headers.
  const build = (to: string) => {
    const pageUrl = unsubscribePageUrl(to);
    const footer = `
      <p style="font-size:12px;color:#8a8a8a;line-height:1.6;margin-top:16px;">
        You're getting this because you signed up for ${escapeHtml(shop.name)} updates or shopped with us.
        <a href="${escapeHtml(pageUrl)}" style="color:#c9a24b;">Unsubscribe</a><br>
        ${escapeHtml(shop.name)} · ${address}
      </p>`;
    return {
      from: cfg.from,
      replyTo: shop.email,
      to,
      subject: params.subject,
      html: shell(content, footer),
      text: `${params.subject}\n\n${params.body}\n\n—\nUnsubscribe: ${pageUrl}\n${shop.name} · ${params.postalAddress}`,
      headers: {
        "List-Unsubscribe": `<${unsubscribeOneClickUrl(to)}>, <mailto:${shop.email}?subject=Unsubscribe>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    };
  };

  let sent = 0;
  let failed = 0;
  for (let i = 0; i < params.recipients.length; i += 100) {
    const chunk = params.recipients.slice(i, i + 100);
    try {
      const { error } = await cfg.resend.batch.send(chunk.map(build));
      if (error) failed += chunk.length;
      else sent += chunk.length;
    } catch {
      failed += chunk.length;
    }
  }
  return { sent, failed };
}

export function shell(inner: string, footerExtra = "") {
  return `<!doctype html><html><body style="margin:0;background:#0a0a0a;color:#f5f3ef;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:520px;margin:0 auto;padding:32px 24px;">
    <div style="font-size:26px;font-weight:800;letter-spacing:1px;text-transform:uppercase;">
      Shoe<span style="color:#c9a24b;">boxx</span>
      <span style="display:block;font-size:10px;letter-spacing:6px;color:#9a9a9a;">Houston</span>
    </div>
    <div style="height:1px;background:#2a2a2a;margin:20px 0;"></div>
    ${inner}
    <div style="height:1px;background:#2a2a2a;margin:24px 0;"></div>
    <p style="font-size:12px;color:#8a8a8a;">${shop.name} · ${shop.cityLabel} · ${(shop.instagramHandle ?? "")}</p>
    ${footerExtra}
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
    ${
      o.fulfillment === "pickup"
        ? pickupCopy("We'll email you the moment it's ready to pick up.") + pickupQrBlock(o.pickupToken)
        : `<p style="color:#c9c9c9;line-height:1.6;margin-top:16px;">We'll follow up with shipping details shortly. Questions? Just reply or hit us on Instagram.</p>`
    }
    <p style="color:#8a8a8a;font-size:12px;line-height:1.6;margin-top:16px;text-transform:uppercase;letter-spacing:1px;">All sales are final — no refunds or returns.</p>
  `);
}

/**
 * The pickup QR: staff scan it at the counter to open the order. It encodes
 * {site}/pickup/{token} (a random token, not the order number).
 */
function pickupQrBlock(token: string | null | undefined) {
  if (!token) return "";
  const site = getSiteUrl();
  const link = `${site}/pickup/${encodeURIComponent(token)}`;
  return `
    <div style="margin-top:16px;padding:16px;background:#ffffff;border-radius:12px;text-align:center;">
      <img src="${site}/api/qr/pickup/${encodeURIComponent(token)}" width="200" height="200" alt="Pickup QR code" style="display:block;margin:0 auto;" />
      <p style="color:#111;font-size:13px;margin:8px 0 0;">Show this at the counter</p>
    </div>
    <p style="color:#8a8a8a;font-size:12px;margin-top:8px;">QR not loading? <a href="${link}" style="color:#c9a24b;">Open your pickup pass</a>.</p>`;
}

/** Pickup instructions shared by the confirmation and "ready" emails. */
function pickupCopy(lead: string) {
  return `
    <p style="color:#c9c9c9;line-height:1.6;margin-top:16px;">${lead}</p>
    <p style="color:#f5f3ef;line-height:1.6;margin-top:8px;"><b>Pickup:</b> ${escapeHtml(shopPickupPlace(shop))}${shop.hours ? `<br/><span style="color:#9a9a9a;">${escapeHtml(shop.hours)}</span>` : ""}</p>
    <p style="color:#c9a24b;line-height:1.6;margin-top:8px;font-weight:700;">Bring a photo ID that matches the name on the card you paid with — we can't hand it over without one.</p>`;
}

export interface PickupReady {
  to: string;
  name: string | null;
  productTitle: string;
  size: string | null;
  orderId: string;
  pickupToken?: string | null;
}

/** "Your pair is ready for pickup." Never throws — returns whether it sent. */
export async function sendPickupReady(p: PickupReady): Promise<boolean> {
  const cfg = await tryGetResend();
  if (!cfg) return false;
  const html = shell(`
    <h1 style="font-size:20px;margin:0 0 8px;">It's ready. Come get it. 🏁</h1>
    <p style="color:#c9c9c9;line-height:1.6;">${p.name ? `${escapeHtml(p.name.split(" ")[0])}, your` : "Your"} <b>${escapeHtml(p.productTitle)}</b>${p.size ? ` (size ${escapeHtml(p.size)})` : ""} is boxed and waiting at the counter.</p>
    ${pickupCopy(`Show this email (order <span style="font-family:monospace;">#${p.orderId.slice(0, 8).toUpperCase()}</span>) at the counter.`)}
    ${pickupQrBlock(p.pickupToken)}
    <p style="color:#8a8a8a;font-size:13px;line-height:1.6;margin-top:16px;">We hold pickups for ${shop.pickupHoldDays} days. Can't make it? Just reply.</p>
  `);
  try {
    const { error } = await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: shop.email,
      to: p.to,
      subject: `Ready for pickup — ${p.productTitle}`,
      html,
    });
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error(`[email] failed to send pickup-ready for order ${p.orderId}:`, err);
    return false;
  }
}

export interface InquiryConfirmation {
  to: string;
  name: string;
  kind: "sell" | "trade" | "contact";
}

/** Confirm we received a customer inquiry (sell/trade offer or contact). */
export async function sendInquiryConfirmation(o: InquiryConfirmation): Promise<boolean> {
  const cfg = await tryGetResend();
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
      replyTo: shop.email,
      to: o.to,
      subject,
      html: shell(`
        <h1 style="font-size:20px;margin:0 0 8px;">${subject}. ✅</h1>
        <p style="color:#c9c9c9;line-height:1.6;">Hey ${escapeHtml(o.name)}, ${lead}</p>
        <p style="color:#c9c9c9;line-height:1.6;margin-top:12px;">In the meantime, the fastest way to reach us is a DM on Instagram.</p>
      `),
    });
    return true;
  } catch (err) {
    console.error("[email] failed to send inquiry confirmation:", err);
    return false;
  }
}

/** Password reset link. Never throws — returns whether it sent. */
export async function sendPasswordResetEmail(p: { to: string; url: string }): Promise<boolean> {
  const cfg = await tryGetResend();
  if (!cfg) {
    console.warn("[email] Resend not configured — skipping password reset email");
    return false;
  }
  try {
    const { error } = await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: shop.email,
      to: p.to,
      subject: `Reset your ${shop.shortName} password`,
      html: shell(`
        <h1 style="font-size:20px;margin:0 0 8px;">Reset your password</h1>
        <p style="color:#c9c9c9;line-height:1.6;">Someone (hopefully you) asked to reset the password for this email. Tap below to choose a new one.</p>
        <a href="${escapeHtml(p.url)}" style="display:inline-block;margin-top:12px;background:#c9a24b;color:#0a0a0a;text-decoration:none;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:12px 22px;border-radius:6px;">Choose a new password</a>
        <p style="color:#8a8a8a;font-size:13px;line-height:1.6;margin-top:20px;">This link works once and expires in 1 hour. If you didn't ask for this, ignore this email — your password won't change.</p>
      `),
    });
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("[email] failed to send password reset email:", err);
    return false;
  }
}

export interface ShippingNotification {
  to: string;
  name: string | null;
  productTitle: string;
  size: string | null;
  carrier: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  orderId: string;
}

/** "Your order shipped" with tracking. Never throws — returns whether it sent. */
export async function sendShippingNotification(s: ShippingNotification): Promise<boolean> {
  const cfg = await tryGetResend();
  if (!cfg) {
    console.warn(`[email] Resend not configured — skipping shipping email for order ${s.orderId}`);
    return false;
  }
  const first = s.name?.trim().split(/\s+/)[0];
  const tracking = s.trackingNumber
    ? `<p style="color:#c9c9c9;line-height:1.6;">${escapeHtml(s.carrier)} tracking: <b style="color:#f5f3ef;">${escapeHtml(s.trackingNumber)}</b></p>`
    : `<p style="color:#c9c9c9;line-height:1.6;">Shipped via ${escapeHtml(s.carrier)}.</p>`;
  const button = s.trackingUrl
    ? `<a href="${escapeHtml(s.trackingUrl)}" style="display:inline-block;margin-top:12px;background:#c9a24b;color:#0a0a0a;text-decoration:none;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:12px 22px;border-radius:6px;">Track package</a>`
    : "";
  try {
    const { error } = await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: shop.email,
      to: s.to,
      subject: `It's on the way — ${s.productTitle}`.replace(/\s+/g, " ").slice(0, 180),
      html: shell(`
        <h1 style="font-size:20px;margin:0 0 8px;">Your pair shipped. 📦</h1>
        <p style="color:#c9c9c9;line-height:1.6;">${first ? `Hey ${escapeHtml(first)}, your` : "Your"} order is on the way:</p>
        <p style="font-size:18px;font-weight:700;margin:12px 0 4px;">${escapeHtml(s.productTitle)}</p>
        ${s.size ? `<p style="color:#9a9a9a;margin:0 0 12px;">Size ${escapeHtml(s.size)}</p>` : ""}
        ${tracking}
        ${button}
        <p style="color:#8a8a8a;font-size:12px;margin-top:20px;">Order ${escapeHtml(s.orderId.slice(0, 8).toUpperCase())} · Questions? Just reply to this email.</p>
      `),
    });
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error(`[email] failed to send shipping email for order ${s.orderId}:`, err);
    return false;
  }
}

export interface InquiryAlert {
  type: "sell" | "trade" | "contact";
  name: string;
  email: string;
  phone: string | null;
  item: string | null;
  askingPrice: number | null;
  message: string | null;
  /** Seller photos attached (viewable in the admin Inbox only). */
  photoCount?: number;
  adminUrl: string;
}

/**
 * Tell the shop a new offer/message came in. Reply-To is the customer, so the
 * owner can answer straight from their mail app. Goes to INQUIRY_NOTIFY_EMAIL
 * (comma-separated allowed), falling back to the shop's public email. Never
 * throws — returns whether it sent.
 */
export async function sendInquiryAlert(a: InquiryAlert): Promise<boolean> {
  const cfg = await tryGetResend();
  if (!cfg) return false;
  const to = (process.env.INQUIRY_NOTIFY_EMAIL || shop.email)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const label = a.type === "sell" ? "Sell offer" : a.type === "trade" ? "Trade offer" : "Message";
  const subject = `New ${label.toLowerCase()} from ${a.name}${a.item ? ` — ${a.item}` : ""}`
    .replace(/\s+/g, " ")
    .slice(0, 180);
  const row = (k: string, v: string) =>
    `<tr><td style="color:#8a8a8a;padding:4px 12px 4px 0;vertical-align:top;white-space:nowrap;">${k}</td><td style="color:#f5f3ef;padding:4px 0;">${v}</td></tr>`;

  const html = shell(`
    <h1 style="font-size:20px;margin:0 0 12px;">New ${label.toLowerCase()} 📥</h1>
    <table style="font-size:14px;border-collapse:collapse;">
      ${row("Name", escapeHtml(a.name))}
      ${row("Email", escapeHtml(a.email))}
      ${a.phone ? row("Phone", escapeHtml(a.phone)) : ""}
      ${a.item ? row("Item", escapeHtml(a.item)) : ""}
      ${a.askingPrice != null ? row("Asking", usd(a.askingPrice)) : ""}
    </table>
    ${
      a.message
        ? `<p style="color:#c9c9c9;line-height:1.6;white-space:pre-wrap;margin-top:16px;">${escapeHtml(a.message)}</p>`
        : ""
    }
    ${
      a.photoCount
        ? `<p style="color:#c9a24b;font-size:14px;margin-top:16px;">📷 ${a.photoCount} photo${a.photoCount === 1 ? "" : "s"} attached — view them in the admin Inbox.</p>`
        : ""
    }
    <p style="color:#8a8a8a;font-size:13px;margin-top:16px;">Hit reply to answer ${escapeHtml(a.name)} directly.</p>
    <a href="${a.adminUrl}" style="display:inline-block;margin-top:8px;background:#c9a24b;color:#0a0a0a;text-decoration:none;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:12px 22px;border-radius:6px;">Open inbox</a>
  `);

  try {
    const { error } = await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: a.email,
      to,
      subject,
      html,
    });
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("[email] failed to send inquiry alert:", err);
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

export interface DisputeAlert {
  amount: number;
  reason: string;
  dueBy: string | null;
  orderId: string | null;
  productTitle: string | null;
  disputeId: string;
}

/**
 * Tell the owner a chargeback was opened, with the response deadline. Goes to
 * INQUIRY_NOTIFY_EMAIL (comma-separated allowed), falling back to the shop's
 * email. Never throws — returns whether it sent.
 */
export async function sendDisputeAlert(d: DisputeAlert): Promise<boolean> {
  const cfg = await tryGetResend();
  if (!cfg) {
    console.error(`[email] dispute ${d.disputeId} opened but email isn't configured`);
    return false;
  }
  const to = (process.env.INQUIRY_NOTIFY_EMAIL || shop.email)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const due = d.dueBy
    ? new Date(d.dueBy).toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "America/Chicago",
      })
    : "see Stripe";
  const reason = d.reason.replace(/_/g, " ");
  const row = (k: string, v: string) =>
    `<tr><td style="color:#8a8a8a;padding:4px 12px 4px 0;vertical-align:top;white-space:nowrap;">${k}</td><td style="color:#f5f3ef;padding:4px 0;">${v}</td></tr>`;
  const html = shell(`
    <h1 style="font-size:20px;margin:0 0 12px;">A customer disputed a payment</h1>
    <p style="color:#c9c9c9;line-height:1.6;">Stripe has taken the amount plus a dispute fee from the balance. Respond with evidence before the deadline, or it's lost automatically.</p>
    <table style="font-size:14px;border-collapse:collapse;margin-top:8px;">
      ${row("Amount", usd(d.amount))}
      ${row("Reason", escapeHtml(reason))}
      ${row("Respond by", `<b>${escapeHtml(due)}</b>`)}
      ${d.productTitle ? row("Item", escapeHtml(d.productTitle)) : ""}
      ${d.orderId ? row("Order", `#${d.orderId.slice(0, 8).toUpperCase()}`) : row("Order", "Not found in the shop's orders — check Stripe")}
    </table>
    <p style="color:#c9c9c9;line-height:1.6;margin-top:16px;">The order in the admin has the evidence: billing and shipping address, IP, Terms acceptance, 3D Secure result, photos of the pair, and tracking or pickup record.</p>
    <a href="https://dashboard.stripe.com/disputes/${encodeURIComponent(d.disputeId)}" style="display:inline-block;margin-top:8px;background:#c9a24b;color:#0a0a0a;text-decoration:none;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:12px 22px;border-radius:6px;">Open in Stripe</a>
  `);
  try {
    const { error } = await cfg.resend.emails.send({
      from: cfg.from,
      to,
      subject: `Dispute opened: ${usd(d.amount)} — respond by ${due}`,
      html,
    });
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("[email] failed to send dispute alert:", err);
    return false;
  }
}

export interface HuntMatchEmail {
  to: string;
  productTitle: string;
  size: string;
  conditionGrade: string;
  price: number;
  /** Private early-access link. */
  url: string;
  /** When the private window ends (the pair goes public). */
  until: Date;
  /** One-click "stop alerts for this pair". */
  stopUrl: string;
}

/** Hunt List match: a private early-access link. Never throws. */
export async function sendHuntMatch(m: HuntMatchEmail): Promise<boolean> {
  const cfg = await tryGetResend();
  if (!cfg) return false;
  const until = m.until.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Chicago",
  });
  try {
    await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: shop.email,
      to: m.to,
      subject: `First dibs: ${m.productTitle} in ${m.size}`,
      html: shell(
        `
      <h1 style="font-size:20px;margin:0 0 8px;">It landed in your size. 🎯</h1>
      <p style="color:#c9c9c9;line-height:1.6;">A pair from your Hunt List just came in. Hunt List members get it before anyone else, until <b>${escapeHtml(until)}</b> (Houston time). After that it goes on the site for everyone.</p>
      <p style="font-size:18px;font-weight:700;margin:12px 0 4px;">${escapeHtml(m.productTitle)}</p>
      <p style="color:#c9c9c9;margin:0 0 12px;">Size ${escapeHtml(m.size)} · ${escapeHtml(m.conditionGrade)} · <span style="color:#c9a24b;font-weight:700;">${usd(m.price)}</span></p>
      <p style="color:#c9c9c9;line-height:1.6;">It's one pair. Everyone on the list for it gets this email, and the first to pay gets it.</p>
      <a href="${m.url}" style="display:inline-block;margin-top:12px;background:#c9a24b;color:#0a0a0a;text-decoration:none;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:12px 22px;border-radius:6px;">Get first dibs</a>
    `,
        `<p style="font-size:11px;color:#6a6a6a;">You asked us to hunt this pair for you. <a href="${m.stopUrl}" style="color:#8a8a8a;">Stop alerts for this pair</a>.</p>`,
      ),
    });
    return true;
  } catch (err) {
    console.error("[email] failed to send hunt match:", err);
    return false;
  }
}

/** "Your Hunt List entry expires soon" with a one-click renew. Never throws. */
export async function sendHuntRenewal(p: {
  to: string;
  productTitle: string;
  size: string | null;
  renewUrl: string;
  stopUrl: string;
}): Promise<boolean> {
  const cfg = await tryGetResend();
  if (!cfg) return false;
  try {
    await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: shop.email,
      to: p.to,
      subject: `Still hunting ${p.productTitle}?`,
      html: shell(
        `
      <h1 style="font-size:20px;margin:0 0 8px;">Still on the hunt?</h1>
      <p style="color:#c9c9c9;line-height:1.6;">Your Hunt List spot for <b>${escapeHtml(p.productTitle)}</b>${p.size ? ` in size <b>${escapeHtml(p.size)}</b>` : ""} expires in a week. Keep it and you'll still get first dibs if it comes in.</p>
      <a href="${p.renewUrl}" style="display:inline-block;margin-top:12px;background:#c9a24b;color:#0a0a0a;text-decoration:none;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:12px 22px;border-radius:6px;">Keep hunting (90 more days)</a>
    `,
        `<p style="font-size:11px;color:#6a6a6a;"><a href="${p.stopUrl}" style="color:#8a8a8a;">Stop hunting this pair</a>.</p>`,
      ),
    });
    return true;
  } catch (err) {
    console.error("[email] failed to send hunt renewal:", err);
    return false;
  }
}

export interface InStoreReceipt {
  to: string;
  productTitle: string;
  size: string;
  conditionGrade: string;
  price: number;
  tax: number;
  depositApplied: number;
  total: number;
  method: "tap" | "cash" | "qr_checkout";
  saleId: string;
}

/** Receipt for an in-store sale logged at the register. Never throws. */
export async function sendInStoreReceipt(r: InStoreReceipt): Promise<boolean> {
  const cfg = await tryGetResend();
  if (!cfg) return false;
  const methodLabel = r.method === "cash" ? "Cash" : r.method === "tap" ? "Card (tap)" : "Card";
  const row = (k: string, v: string, gold = false) =>
    `<tr><td style="padding:6px 0;color:#9a9a9a;">${k}</td><td style="padding:6px 0;text-align:right;${gold ? "color:#c9a24b;font-weight:700;" : ""}">${v}</td></tr>`;
  const html = shell(`
    <h1 style="font-size:20px;margin:0 0 8px;">Thanks for shopping with us. 🔥</h1>
    <p style="color:#c9c9c9;line-height:1.6;">Here's your receipt from ${escapeHtml(shop.name)}.</p>
    <table style="width:100%;margin-top:16px;border-collapse:collapse;">
      ${row("Item", escapeHtml(r.productTitle))}
      ${row("Size / Condition", `${escapeHtml(r.size)} · ${escapeHtml(r.conditionGrade)}`)}
      ${row("Price", usd(r.price))}
      ${r.tax > 0 ? row("Sales tax", usd(r.tax)) : ""}
      ${r.depositApplied > 0 ? row("Hold deposit (paid earlier)", `−${usd(r.depositApplied)}`) : ""}
      ${row(`Paid today · ${methodLabel}`, usd(r.total), true)}
      ${row("Receipt", `<span style="font-family:monospace;font-size:12px;">#${r.saleId.slice(0, 8).toUpperCase()}</span>`)}
    </table>
    <p style="color:#8a8a8a;font-size:12px;line-height:1.6;margin-top:16px;text-transform:uppercase;letter-spacing:1px;">All sales are final — no refunds or returns.</p>
  `);
  try {
    const { error } = await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: shop.email,
      to: r.to,
      subject: `Your receipt — ${r.productTitle}`,
      html,
    });
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("[email] in-store receipt failed:", err);
    return false;
  }
}

export interface HoldConfirmation {
  to: string;
  name: string | null;
  productTitle: string;
  size: string | null;
  deposit: number;
  priceAtHold: number;
  expiresAt: string;
  pickupAt: string | null;
}

/** "Your pair is on hold." Never throws. */
export async function sendHoldConfirmation(h: HoldConfirmation): Promise<boolean> {
  const cfg = await tryGetResend();
  if (!cfg) return false;
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString("en-US", {
      timeZone: shop.timezone,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  const balance = Math.max(h.priceAtHold - h.deposit, 0);
  const html = shell(`
    <h1 style="font-size:20px;margin:0 0 8px;">It's on hold for you. 🔒</h1>
    <p style="color:#c9c9c9;line-height:1.6;">${h.name ? `${escapeHtml(h.name.split(" ")[0])}, we're` : "We're"} holding <b>${escapeHtml(h.productTitle)}</b>${h.size ? ` (size ${escapeHtml(h.size)})` : ""} for you until <b>${escapeHtml(fmt(h.expiresAt))}</b>.</p>
    ${h.pickupAt ? `<p style="color:#c9c9c9;line-height:1.6;">You said you'd come by <b>${escapeHtml(fmt(h.pickupAt))}</b>.</p>` : ""}
    <table style="width:100%;margin-top:16px;border-collapse:collapse;">
      <tr><td style="padding:6px 0;color:#9a9a9a;">Deposit paid</td><td style="padding:6px 0;text-align:right;">${usd(h.deposit)}</td></tr>
      <tr><td style="padding:6px 0;color:#9a9a9a;">Left to pay at pickup</td><td style="padding:6px 0;text-align:right;color:#c9a24b;font-weight:700;">${usd(balance)} + tax</td></tr>
    </table>
    ${pickupCopy("Come by any time before the hold ends.")}
    <p style="color:#8a8a8a;font-size:12px;line-height:1.6;margin-top:16px;">The deposit counts toward the price. If you don't pick up before the hold ends, the pair goes back on sale and the deposit isn't refunded.</p>
  `);
  try {
    const { error } = await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: shop.email,
      to: h.to,
      subject: `On hold — ${h.productTitle}`,
      html,
    });
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("[email] hold confirmation failed:", err);
    return false;
  }
}
