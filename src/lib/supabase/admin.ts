import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getPublicEnv, getServerEnv } from "@/lib/env";
import type { Database } from "@/lib/types/database";

/**
 * Service-role client — BYPASSES RLS. Server-only (the `server-only` import
 * makes bundling it into client code a build error). The ONLY places this is
 * allowed: the Stripe webhook (reserved -> sold) and privileged admin writes.
 * Never expose this to the browser, and never read cost_basis into a client
 * payload.
 */
export function createSupabaseAdminClient() {
  const { NEXT_PUBLIC_SUPABASE_URL } = getPublicEnv();
  const { SUPABASE_SERVICE_ROLE_KEY } = getServerEnv();

  return createClient<Database>(
    NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
