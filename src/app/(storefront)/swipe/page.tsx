import type { Metadata } from "next";
import { currentShopper } from "@/lib/customers/identity";
import { readSwipePrefs } from "@/lib/swipe/prefs";
import { SwipeDeck } from "@/components/swipe/swipe-deck";

export const metadata: Metadata = {
  title: "Swipe",
  description: "Swipe through shoes and clothing in your size. Tap Notify me and we'll email you first when it comes in.",
};
export const dynamic = "force-dynamic";

export default async function SwipePage() {
  const shopper = await currentShopper();
  const prefs = await readSwipePrefs(shopper.customerId);

  return (
    <div className="mx-auto max-w-xl px-4 pb-20 pt-8">
      <header className="mb-6 text-center">
        <h1 className="font-display text-4xl uppercase leading-none text-foreground">Swipe the rack</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
          Swipe right if you&rsquo;d buy it at that price, left to pass. See something we don&rsquo;t have? Tap{" "}
          <span className="text-gold">Notify me</span>{" "}
          and we&rsquo;ll email you first when it comes in your size.
        </p>
      </header>
      <SwipeDeck initialPrefs={prefs} identified={!!shopper.customerId && !!shopper.email} />
    </div>
  );
}
