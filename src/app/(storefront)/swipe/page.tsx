import type { Metadata } from "next";
import { cookies } from "next/headers";
import { currentShopper } from "@/lib/customers/identity";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { cleanSizeList } from "@/lib/sizes";
import { SwipeDeck } from "@/components/swipe/swipe-deck";

export const metadata: Metadata = {
  title: "Swipe",
  description: "Swipe through pairs, hunt the ones you want, and get first dibs when they land in your size.",
};
export const dynamic = "force-dynamic";

export default async function SwipePage() {
  const shopper = await currentShopper();
  let sizes: string[] = [];
  if (shopper.customerId) {
    const { data } = await createSupabaseAdminClient()
      .from("customers")
      .select("shoe_sizes")
      .eq("id", shopper.customerId)
      .maybeSingle();
    sizes = data?.shoe_sizes ?? [];
  }
  if (!sizes.length) sizes = cleanSizeList(((await cookies()).get("sbx_sizes")?.value ?? "").split(","));

  return (
    <div className="mx-auto max-w-xl px-4 pb-20 pt-8">
      <header className="mb-6 text-center">
        <h1 className="font-display text-4xl uppercase leading-none text-foreground">Swipe the rack</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
          Right if you&rsquo;d buy it at that price, left to pass, up to hunt it. Hunt a pair and you get first dibs
          the moment it lands in your size.
        </p>
      </header>
      <SwipeDeck initialSizes={sizes} identified={!!shopper.customerId && !!shopper.email} />
    </div>
  );
}
