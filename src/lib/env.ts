import { z } from "zod";

/**
 * Environment access. Public (NEXT_PUBLIC_*) vars are inlined at build time and
 * safe in the browser. Server secrets are validated lazily so the storefront UI
 * can build/render before real keys are wired, but any code path that actually
 * needs a secret fails loudly with a precise message.
 */

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  NEXT_PUBLIC_SITE_URL: z.string().url().optional(),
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
    z.object({ SUPABASE_SERVICE_ROLE_KEY: z.string().min(1) }),
    "Supabase service-role",
  ).SUPABASE_SERVICE_ROLE_KEY;
}

export function getStripeEnv() {
  return requireServer(
    z.object({ STRIPE_SECRET_KEY: z.string().min(1) }),
    "Stripe secret",
  );
}

export function getStripeWebhookSecret(): string {
  return requireServer(
    z.object({ STRIPE_WEBHOOK_SECRET: z.string().min(1) }),
    "Stripe webhook",
  ).STRIPE_WEBHOOK_SECRET;
}

export function getResendEnv() {
  return requireServer(
    z.object({
      RESEND_API_KEY: z.string().min(1),
      RESEND_FROM_EMAIL: z.string().min(1),
    }),
    "Resend",
  );
}

export function getSiteUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")
  );
}
