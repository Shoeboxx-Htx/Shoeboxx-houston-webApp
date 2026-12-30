import { redirect } from "next/navigation";
import { getMyProfile, isOwner } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { shopFromRow } from "@/lib/shop";
import Link from "next/link";
import { ArrowRight, ListChecks } from "lucide-react";
import { getAdminHiddenPages } from "@/lib/queries/admin";
import { MenuPages } from "@/components/admin/settings/menu-pages";
import { ShopSettingsForm } from "@/components/admin/settings/shop-settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const profile = await getMyProfile();
  if (!isOwner(profile)) redirect("/admin");

  // Read fresh (not the cached copy) so the form shows what's saved.
  const supabase = await createSupabaseServerClient();
  const [{ data, error }, hiddenPages] = await Promise.all([
    supabase.from("shop_settings").select("*").eq("id", 1).maybeSingle(),
    getAdminHiddenPages(),
  ]);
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
      <Link
        href="/admin/setup"
        className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground/30"
      >
        <ListChecks className="size-5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-foreground">Setup check</span>
          <span className="block text-sm text-muted-foreground">
            See if payments, email, shipping and the database are ready.
          </span>
        </span>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
      </Link>
      {(error || !data) && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700">
          The settings table isn&rsquo;t set up yet (see the setup check). Showing the built-in defaults.
        </p>
      )}
      <ShopSettingsForm initial={settings} />
      <MenuPages hiddenPages={hiddenPages} />
    </div>
  );
}
