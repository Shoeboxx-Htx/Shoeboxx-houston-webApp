import { createClient } from "@supabase/supabase-js";
import { getPublicEnv } from "@/lib/env";
import type { Database } from "@/lib/types/database";

/**
 * Plain anon client with no session/cookies — safe to use inside cached,
 * non-request-scoped contexts (e.g. unstable_cache). Reads go through RLS as
 * the anon role, i.e. only the public views. Never use for admin writes.
 */
export function createSupabasePublicClient() {
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = getPublicEnv();
  return createClient<Database>(
    NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
