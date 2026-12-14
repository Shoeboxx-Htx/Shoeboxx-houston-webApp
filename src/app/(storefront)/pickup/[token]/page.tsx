import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { can, getMyProfile } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/env";
import { qrSvg } from "@/lib/qr";
import { getShopSettings } from "@/lib/shop-settings";
import { shopPickupPlace } from "@/lib/shop";

export const metadata: Metadata = { title: "Pickup pass", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The customer's pickup pass (linked from their emails and account). Staff who
 * open or scan it are taken straight to the handover screen for the order.
 */
export default async function PickupPassPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(token)) redirect("/");

  const profile = await getMyProfile();
  if (can(profile, "manage_orders")) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.from("orders").select("id").eq("pickup_token", token).maybeSingle();
    if (data) redirect(`/admin/handover/${data.id}`);
  }

  const shop = await getShopSettings();
  const svg = await qrSvg(`${getSiteUrl()}/pickup/${token}`, { margin: 2 });

  return (
    <div className="mx-auto max-w-sm px-4 py-12 text-center">
      <h1 className="font-display text-3xl uppercase text-foreground">Pickup pass</h1>
      <p className="mt-2 text-sm text-muted-foreground">Show this at the counter with a photo ID that matches the card you paid with.</p>
      <div
        className="mx-auto mt-6 w-64 rounded-2xl bg-white p-3 [&>svg]:h-auto [&>svg]:w-full"
        // Generated on our server from our own URL.
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <p className="mt-6 text-sm text-foreground">{shopPickupPlace(shop)}</p>
      {shop.hours && <p className="text-sm text-muted-foreground">{shop.hours}</p>}
      <p className="mt-4 text-xs text-muted-foreground">We&rsquo;ll email you when it&rsquo;s ready. {shop.pickupPromise}.</p>
    </div>
  );
}
