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

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  STRIPE_SECRET_KEY: z.string().min(1),
  STRIPE_WEBHOOK_SECRET: z.string().min(1),
  RESEND_API_KEY: z.string().min(1),
  RESEND_FROM_EMAIL: z.string().email(),
});

type ServerEnv = z.infer<typeof serverSchema>;
let cachedServer: ServerEnv | null = null;

/**
 * Validates and returns server-only secrets. Never import this from a Client
 * Component. Throws a precise error naming any missing var.
 */
export function getServerEnv(): ServerEnv {
  if (cachedServer) return cachedServer;
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Missing/invalid server env vars: ${parsed.error.issues
        .map((i) => i.path.join("."))
        .join(", ")}. See .env.example.`,
    );
  }
  cachedServer = parsed.data;
  return cachedServer;
}

export function getSiteUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")
  );
}
