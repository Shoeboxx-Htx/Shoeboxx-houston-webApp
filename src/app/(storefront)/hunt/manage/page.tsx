import type { Metadata } from "next";
import Link from "next/link";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { newExpiry, verifyHuntEntryLink } from "@/lib/hunt/matching";
import { HuntManageConfirm } from "@/components/hunt/hunt-manage-confirm";

export const metadata: Metadata = { title: "Hunt List", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * One-click links from Hunt List emails: stop (asks to confirm, so link
 * scanners can't cancel it). "renew" links from older renewal emails still
 * work (GET is safe: it only extends the entry); we no longer send those.
 */
export default async function HuntManagePage({
  searchParams,
}: {
  searchParams: Promise<{ a?: string; e?: string; s?: string }>;
}) {
  const { a, e, s } = await searchParams;
  const valid = !!a && !!e && /^[0-9a-f-]{36}$/i.test(e) && verifyHuntEntryLink(a, e, s ?? null);
  let message = "This link isn't valid anymore.";

  if (valid && a === "renew") {
    const { data } = await createSupabaseAdminClient()
      .from("waitlist_entries")
      .update({ expires_at: newExpiry(), renewal_sent_at: null, status: "open" })
      .eq("id", e!)
      .in("status", ["open", "expired"])
      .select("id")
      .maybeSingle();
    message = data ? "Done. You're on the Hunt List for another year." : "That entry is already closed.";
  }

  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="font-display text-3xl uppercase text-foreground">Hunt List</h1>
      {valid && a === "stop" ? (
        <HuntManageConfirm entryId={e!} sig={s!} />
      ) : (
        <p className="mt-4 text-muted-foreground">{message}</p>
      )}
      <Link href="/shop" className="mt-8 inline-block text-sm text-gold hover:underline">
        Shop the rack
      </Link>
    </div>
  );
}
