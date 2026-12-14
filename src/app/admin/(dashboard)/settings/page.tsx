import { redirect } from "next/navigation";
import { getMyProfile, isOwner } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { shopFromRow } from "@/lib/shop";
import { ShopSettingsForm } from "@/components/admin/settings/shop-settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const profile = await getMyProfile();
  if (!isOwner(profile)) redirect("/admin");

  // Read fresh (not the cached copy) so the form shows what's saved.
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("shop_settings").select("*").eq("id", 1).maybeSingle();
  const settings = shopFromRow(data as Record<string, unknown> | null);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Shop settings</h1>
        <p className="text-sm text-muted-foreground">
          Everything that&rsquo;s specific to this shop, in one place. Changes show on the site,
          in emails, at checkout and on shipping labels right away.
        </p>
      </div>
      {(error || !data) && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700">
          The settings table isn&rsquo;t set up yet (run migration 0020). Showing the built-in defaults.
        </p>
      )}
      <ShopSettingsForm initial={settings} />
    </div>
  );
}
