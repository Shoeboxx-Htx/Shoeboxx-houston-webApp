import type { Metadata } from "next";
import { currentShopper } from "@/lib/customers/identity";
import { readSwipePrefs } from "@/lib/swipe/prefs";
import { SwipeDeck } from "@/components/swipe/swipe-deck";
import { DISCOVER } from "@/lib/discover";

export const metadata: Metadata = {
  title: DISCOVER.name,
  description: "Pairs and pieces in your size, one at a time. Keep what you like, pass on the rest.",
};
export const dynamic = "force-dynamic";

/** The swipe deck: a quick, optional way to browse in your size. */
export default async function DiscoverPage() {
  const shopper = await currentShopper();
  const prefs = await readSwipePrefs(shopper.customerId);

  return (
    <div className="mx-auto max-w-xl px-4 pb-20 pt-5 sm:pt-8">
      <header className="mb-4 text-center sm:mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{DISCOVER.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{DISCOVER.blurb}</p>
      </header>
      <SwipeDeck initialPrefs={prefs} identified={!!shopper.customerId && !!shopper.email} />
    </div>
  );
}
