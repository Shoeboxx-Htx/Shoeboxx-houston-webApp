"use server";

import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifyHuntEntryLink } from "@/lib/hunt/matching";

/** "Stop alerts for this pair" from an email link (signed, so only that entry). */
export async function stopHuntFromLinkAction(entryId: string, sig: string): Promise<{ ok: boolean; message: string }> {
  const parsed = z.object({ entryId: z.string().uuid(), sig: z.string().max(100) }).safeParse({ entryId, sig });
  if (!parsed.success || !verifyHuntEntryLink("stop", parsed.data.entryId, parsed.data.sig)) {
    return { ok: false, message: "This link isn't valid anymore." };
  }
  await createSupabaseAdminClient()
    .from("waitlist_entries")
    .update({ status: "cancelled" })
    .eq("id", parsed.data.entryId)
    .eq("status", "open");
  return { ok: true, message: "Done. We've stopped hunting that pair for you." };
}
