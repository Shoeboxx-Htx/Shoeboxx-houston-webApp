import Link from "next/link";
import { getHuntBoard } from "@/lib/queries/hunt-admin";
import { can, getMyProfile, requirePermission } from "@/lib/auth/profile";
import { HUNT_CONDITION_LABELS, HUNT_EARLY_ACCESS_MINUTES } from "@/lib/constants";
import { getShopSettings } from "@/lib/shop-settings";
import { shopTime } from "@/lib/shop-time";

export const dynamic = "force-dynamic";

const SOURCE_LABELS: Record<string, string> = {
  product_page: "product page",
  sold_page: "sold page",
  search: "search",
  swipe: "swipe deck",
  account: "account",
  manual: "staff",
  legacy: "old waitlist",
};

function usd(n: number | null) {
  return n == null ? "—" : `$${Math.round(n).toLocaleString()}`;
}

export default async function HuntListAdminPage() {
  await requirePermission("manage_orders");
  const { timezone: tz } = await getShopSettings();
  const [board, me] = await Promise.all([getHuntBoard(), getMyProfile()]);
  const canSeeCustomers = can(me, "manage_customers");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Hunt List</h1>
        <p className="text-sm text-muted-foreground">
          Your buying list: what people are waiting for, in what size, and what they&rsquo;d pay. When you add a
          matching pair, they get a private link for {HUNT_EARLY_ACCESS_MINUTES} minutes before it goes public.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Open entries", value: board.openEntries },
          { label: "People hunting", value: board.people },
          { label: "Early-access links, 30 days", value: board.offers30d },
          { label: "Sold through links, 30 days", value: board.sold30d },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{s.value}</p>
          </div>
        ))}
      </div>

      <section>
        <h2 className="mb-2 font-medium text-foreground">Most wanted (style × size)</h2>
        {board.rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">
            No one is hunting anything yet. Entries come from product pages, the Sold page, searches with no results
            and the swipe deck.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="px-3 py-2 font-medium">Pair</th>
                  <th className="px-3 py-2 font-medium">Size</th>
                  <th className="px-3 py-2 text-right font-medium">Waiting</th>
                  <th className="px-3 py-2 text-right font-medium">Median max</th>
                  <th className="px-3 py-2 font-medium">Condition</th>
                  <th className="px-3 py-2 text-right font-medium">In stock</th>
                </tr>
              </thead>
              <tbody>
                {board.rows.map((r) => (
                  <tr key={`${r.productId}|${r.size ?? ""}`} className="border-b border-border/60 align-top last:border-0">
                    <td className="px-3 py-2">
                      <Link href={`/admin/products/${r.productId}`} className="font-medium text-foreground hover:underline">
                        {r.label}
                      </Link>
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-muted-foreground">
                          Who &amp; where from (
                          {Object.entries(r.sources)
                            .map(([k, v]) => `${v} ${SOURCE_LABELS[k] ?? k}`)
                            .join(", ")}
                          )
                        </summary>
                        <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                          {r.people.map((p, i) => (
                            <li key={i}>
                              {canSeeCustomers && p.customerId ? (
                                <Link href={`/admin/customers/${p.customerId}`} className="text-foreground hover:underline">
                                  {p.email ?? "customer"}
                                </Link>
                              ) : (
                                <span className="text-foreground">{p.email ?? "customer"}</span>
                              )}{" "}
                              · {HUNT_CONDITION_LABELS[p.conditionPref]} · max {usd(p.maxPrice)} · since{" "}
                              {shopTime(p.createdAt, tz)}
                            </li>
                          ))}
                        </ul>
                      </details>
                    </td>
                    <td className="px-3 py-2 tabular-nums">{r.size ?? "any"}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{r.waiting}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {usd(r.medianMax)}
                      {r.maxPrices.length > 0 && (
                        <span className="block text-[11px] text-muted-foreground">
                          {r.maxPrices.length} of {r.waiting} set one
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {r.conditions.new > 0 && <span className="mr-2">{r.conditions.new} new only</span>}
                      {r.conditions.used > 0 && <span className="mr-2">{r.conditions.used} used OK</span>}
                      {r.conditions.any > 0 && <span>{r.conditions.any} either</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.inStock}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Five or more people waiting on one size usually means it&rsquo;s worth buying, and that it may be priced
          too low.
        </p>
      </section>

      {board.searches.length > 0 && (
        <section>
          <h2 className="mb-2 font-medium text-foreground">Searched for, not in stock</h2>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="px-3 py-2 font-medium">Search</th>
                  <th className="px-3 py-2 font-medium">Sizes</th>
                  <th className="px-3 py-2 text-right font-medium">Waiting</th>
                  <th className="px-3 py-2 text-right font-medium">Latest</th>
                </tr>
              </thead>
              <tbody>
                {board.searches.map((s) => (
                  <tr key={s.query} className="border-b border-border/60 last:border-0">
                    <td className="px-3 py-2 text-foreground">&ldquo;{s.query}&rdquo;</td>
                    <td className="px-3 py-2 text-xs tabular-nums text-muted-foreground">{s.sizes.join(", ") || "any"}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{s.waiting}</td>
                    <td className="px-3 py-2 text-right text-xs text-muted-foreground">
                      {shopTime(s.latest, tz)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Search entries aren&rsquo;t tied to a style yet, so they aren&rsquo;t auto-matched. Reach out from the
            customer&rsquo;s profile when you get one.
          </p>
        </section>
      )}
    </div>
  );
}
