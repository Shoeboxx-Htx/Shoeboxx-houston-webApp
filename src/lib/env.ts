import { z } from "zod";

/**
 * Environment access. Public (NEXT_PUBLIC_*) vars are inlined at build time and
 * safe in the browser. Server secrets are validated lazily so the storefront UI
 * can build/render before real keys are wired, but any code path that actually
 * needs a secret fails loudly with a precise message.
 */

/**
 * Copy-paste tolerance: values are trimmed, and URLs are reduced to their
 * origin, so "https://x.supabase.co/rest/v1/ " or a trailing slash still works.
 * (A pasted path made every Supabase call fail with "Invalid path specified".)
 */
const originUrl = z
  .string()
  .trim()
  .url()
  .transform((u) => new URL(u).origin);

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: originUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().trim().min(1),
  NEXT_PUBLIC_SITE_URL: originUrl.optional(),
});

// Referenced statically so Next inlines them into the client bundle.
const rawPublic = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
};

export function getPublicEnv() {
  const parsed = publicSchema.safeParse(rawPublic);
  if (!parsed.success) {
    throw new Error(
      `Missing/invalid public Supabase env vars: ${parsed.error.issues
        .map((i) => i.path.join("."))
        .join(", ")}. Copy .env.example to .env.local and fill them in.`,
    );
  }
  return parsed.data;
}

/**
 * Server secrets are validated in small independent groups so that a code path
 * needing (say) only the service-role key doesn't require Stripe/Resend keys to
 * be present. Each getter throws a precise error naming any missing var. Never
 * import these from a Client Component.
 */
function requireServer<S extends z.ZodTypeAny>(schema: S, label: string): z.infer<S> {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Missing/invalid ${label} env vars: ${parsed.error.issues
        .map((i) => i.path.join("."))
        .join(", ")}. See .env.example.`,
    );
  }
  return parsed.data;
}

export function getServiceRoleKey(): string {
  return requireServer(
    z.object({ SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(1) }),
    "Supabase service-role",
  ).SUPABASE_SERVICE_ROLE_KEY;
}

export function getStripeEnv() {
  return requireServer(
    z.object({ STRIPE_SECRET_KEY: z.string().trim().min(1) }),
    "Stripe secret",
  );
}

export function getStripeWebhookSecret(): string {
  return requireServer(
    z.object({ STRIPE_WEBHOOK_SECRET: z.string().trim().min(1) }),
    "Stripe webhook",
  ).STRIPE_WEBHOOK_SECRET;
}

export function getResendEnv() {
  return requireServer(
    z.object({
      RESEND_API_KEY: z.string().trim().min(1),
      RESEND_FROM_EMAIL: z.string().trim().min(1),
    }),
    "Resend",
  );
}

/** Canonical site origin (no trailing slash), e.g. "https://shop.example". */
export function getSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    // On the live site use its real domain, never a one-off deployment address:
    // QR labels, emails and Stripe's return links must outlive the next deploy.
    (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
  try {
    return new URL(raw).origin;
  } catch {
    return raw.replace(/\/+$/, "");
  }
}

/**
 * Checkout features that depend on Stripe Dashboard setup, so they can be
 * turned on once that setup is done (a session using them fails otherwise):
 *   STRIPE_AUTOMATIC_TAX=true  — Stripe Tax: needs tax registrations + origin
 *                               address in Dashboard → Tax.
 *   STRIPE_REQUIRE_TERMS=false — turns OFF the required Terms checkbox. On by
 *                               default; needs a Terms URL in Dashboard →
 *                               Settings → Public details.
 */
export function getCheckoutFlags(): { automaticTax: boolean; requireTerms: boolean } {
  const on = (v: string | undefined) => /^(1|true|yes|on)$/i.test((v ?? "").trim());
  const off = (v: string | undefined) => /^(0|false|no|off)$/i.test((v ?? "").trim());
  return {
    automaticTax: on(process.env.STRIPE_AUTOMATIC_TAX),
    requireTerms: !off(process.env.STRIPE_REQUIRE_TERMS),
  };
}
