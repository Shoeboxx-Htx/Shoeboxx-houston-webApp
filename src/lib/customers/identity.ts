import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { getServiceRoleKey } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { packSigned, unpackSigned } from "@/lib/customers/signing";
import type { CustomerSource } from "@/lib/constants";

/**
 * Who is this shopper?
 *   1. Signed in -> their customer record (customers.user_id).
 *   2. Gave us their email (Hunt List, swipe deck) -> a signed "remembered
 *      shopper" cookie holding their customer id.
 *   3. Otherwise an anonymous browser id; once they identify, everything that
 *      id did (views, swipes) moves onto their profile.
 * The cookies are httpOnly and only ever set from server actions / route
 * handlers.
 */

export const ANON_COOKIE = "sbx_aid";
export const CUSTOMER_COOKIE = "sbx_cid";
const YEAR = 60 * 60 * 24 * 365;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function linkSecret(): string {
  const explicit = process.env.UNSUBSCRIBE_SECRET?.trim();
  return createHash("sha256")
    .update(`shoeboxx-customer:${explicit || getServiceRoleKey()}`)
    .digest("hex");
}

const cookieOpts = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: YEAR,
};

/** The anonymous browser id, or null if none yet (readable anywhere). */
export async function readAnonId(): Promise<string | null> {
  const v = (await cookies()).get(ANON_COOKIE)?.value;
  return v && UUID_RE.test(v) ? v : null;
}

/** The anonymous browser id, created if missing (server actions / route handlers only). */
export async function ensureAnonId(): Promise<string> {
  const existing = await readAnonId();
  if (existing) return existing;
  const id = randomUUID();
  (await cookies()).set(ANON_COOKIE, id, cookieOpts);
  return id;
}

async function rememberedCustomerId(): Promise<string | null> {
  const v = unpackSigned("cid", (await cookies()).get(CUSTOMER_COOKIE)?.value, linkSecret());
  return v && UUID_RE.test(v) ? v : null;
}

/** Remember an identified shopper on this browser (server actions only). */
export async function rememberCustomer(customerId: string): Promise<void> {
  (await cookies()).set(CUSTOMER_COOKIE, packSigned("cid", customerId, linkSecret()), cookieOpts);
}

export interface Shopper {
  customerId: string | null;
  anonId: string | null;
  userId: string | null;
  email: string | null;
}

/** Resolve the current shopper without creating anything. */
export async function currentShopper(): Promise<Shopper> {
  const anonId = await readAnonId();
  const admin = createSupabaseAdminClient();

  const server = await createSupabaseServerClient();
  const {
    data: { user },
  } = await server.auth.getUser();
  if (user) {
    const { data } = await admin
      .from("customers")
      .select("id, email")
      .eq("user_id", user.id)
      .maybeSingle();
    if (data) return { customerId: data.id, anonId, userId: user.id, email: data.email };
    // Logins created before 0016 (or whose trigger missed) get a record now.
    const { data: id } = await admin.rpc("upsert_customer", {
      p_email: user.email ?? null,
      p_user_id: user.id,
      p_source: "signup",
    });
    return { customerId: id ?? null, anonId, userId: user.id, email: user.email ?? null };
  }

  const remembered = await rememberedCustomerId();
  if (remembered) {
    const { data } = await admin.from("customers").select("id, email").eq("id", remembered).maybeSingle();
    if (data) return { customerId: data.id, anonId, userId: null, email: data.email };
  }

  if (anonId) {
    const { data } = await admin
      .from("customer_anon_links")
      .select("customer_id")
      .eq("anon_id", anonId)
      .maybeSingle();
    if (data) return { customerId: data.customer_id, anonId, userId: null, email: null };
  }
  return { customerId: null, anonId, userId: null, email: null };
}

/**
 * Find-or-create the customer for an email/phone the shopper just gave us,
 * tie this browser to them, and remember them. Server actions only.
 */
export async function identifyShopper(input: {
  email?: string | null;
  phone?: string | null;
  name?: string | null;
  source: CustomerSource;
}): Promise<string | null> {
  const admin = createSupabaseAdminClient();
  const server = await createSupabaseServerClient();
  const {
    data: { user },
  } = await server.auth.getUser();

  const { data: customerId, error } = await admin.rpc("upsert_customer", {
    p_email: input.email ?? null,
    p_phone: input.phone ?? null,
    p_name: input.name ?? null,
    p_user_id: user?.id ?? null,
    p_source: input.source,
  });
  if (error || !customerId) return null;

  const anonId = await ensureAnonId();
  await admin.rpc("link_anon_to_customer", { p_anon_id: anonId, p_customer_id: customerId });
  if (!user) await rememberCustomer(customerId);
  return customerId;
}

/** Hashed client IP, for throttles (never stored raw). */
export async function clientKey(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}
