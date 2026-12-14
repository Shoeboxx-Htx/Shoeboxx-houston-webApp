import Link from "next/link";
import { getAnalytics } from "@/lib/queries/admin";
import { formatUsd } from "@/components/product/price";
import { StatTile, RankedBars } from "@/components/admin/analytics/stat-tile";
import { RevenueChart } from "@/components/admin/analytics/revenue-chart";
import { requirePermission } from "@/lib/auth/profile";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  await requirePermission("view_financials");
  const a = await getAnalytics();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
          Analytics
        </h1>
        <p className="text-sm text-muted-foreground">
          Revenue, margin, and velocity — with the gaps shown honestly.
        </p>
      </div>

      {/* Headline stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile
          label="Revenue"
          value={formatUsd(a.revenue.total)}
          sub={`${formatUsd(a.revenue.confirmed)} confirmed · ${formatUsd(a.revenue.estimated)} estimated`}
        />
        <StatTile
          label="Units sold"
          value={String(a.unitsSold)}
          sub={`${formatUsd(a.revenue.online)} online · ${formatUsd(a.revenue.inStore)} in-store`}
        />
        <StatTile
          label="Margin"
          value={a.margin ? formatUsd(a.margin.total) : "—"}
          sub={
            a.margin
              ? `across ${a.margin.knownCount} of ${a.margin.soldCount} sold (cost known)`
              : "add cost basis to sold units to see margin"
          }
        />
        <StatTile
          label="Avg sell-through"
          value={a.sellThrough.avgDays != null ? `${a.sellThrough.avgDays} days` : "—"}
          sub={a.sellThrough.count ? `across ${a.sellThrough.count} sold` : "no sales yet"}
        />
        <StatTile
          label="Inventory at ask"
          value={formatUsd(a.inventory.valueAtAsk)}
          sub={`${a.inventory.availableCount} available`}
        />
        <StatTile
          label="Inventory at cost"
          value={formatUsd(a.inventory.valueAtCost)}
          sub={`${a.inventory.costKnownCount} of ${a.inventory.availableCount} with cost`}
        />
      </div>

      <RevenueChart data={a.byMonth} />

      <div className="grid gap-3 sm:grid-cols-2">
        <RankedBars title="Top brands sold" items={a.topBrands} />
        <RankedBars title="Top sizes sold" items={a.topSizes} />
      </div>

      {/* Waitlist demand — a sourcing signal */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="mb-1 flex items-baseline justify-between">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Hunt List demand — what to source next
          </h3>
          <Link href="/admin/waitlist" className="text-xs text-muted-foreground hover:text-foreground">
            Manage
          </Link>
        </div>
        {a.demand.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No open waitlist demand right now.
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {a.demand.slice(0, 8).map((d) => (
              <li key={`${d.productId}-${d.size}`} className="flex items-center justify-between gap-3 py-2.5">
                <Link
                  href={`/admin/products/${d.productId}`}
                  className="min-w-0 truncate text-sm text-foreground hover:text-gold"
                >
                  {d.label}
                  <span className="text-muted-foreground">
                    {" "}
                    · {d.size ?? "any size"}
                  </span>
                </Link>
                <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium tabular-nums">
                  {d.count} waiting
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
