import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Per-visitor hourly cap for a public action, logged in rate_limit_events
 * (service_role only). The visitor's IP is hashed, never stored raw.
 * Returns true when the call is allowed (and records it). Fails open if the
 * log can't be read, so a database hiccup never blocks a sale.
 */
export async function allowPerHour(kind: string, limit: number): Promise<boolean> {
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
  const key = createHash("sha256").update(`${kind}:${ip}`).digest("hex").slice(0, 32);
  const admin = createSupabaseAdminClient();

  const { count, error } = await admin
    .from("rate_limit_events")
    .select("id", { count: "exact", head: true })
    .eq("kind", kind)
    .eq("key", key)
    .gte("created_at", new Date(Date.now() - 3600_000).toISOString());
  if (error) return true;
  if ((count ?? 0) >= limit) return false;
  await admin.from("rate_limit_events").insert({ kind, key });
  return true;
}
