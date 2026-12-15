import Link from "next/link";
import { requirePermission } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { brandConditionGap, priceCurve, styleDemand, type SwipeLike } from "@/lib/swipe/insights";
import { loadTasteProducts } from "@/lib/taste/load";
import { attributeDemand, type AttributeDemand } from "@/lib/taste/demand";

export const dynamic = "force-dynamic";

const pct = (n: number | null) => (n == null ? "—" : `${Math.round(n * 100)}%`);
const usd = (n: number | null) => (n == null ? "—" : `$${Math.round(n).toLocaleString()}`);

function ninetyDaysAgo(): string {
  return new Date(Date.now() - 90 * 86_400_000).toISOString();
}

export default async function SwipeInsightsPage() {
  await requirePermission("manage_customers");
  const supabase = await createSupabaseServerClient();
  const since = ninetyDaysAgo();
  const { data: swipes } = await supabase
    .from("swipes")
    .select("product_id, size, condition, shown_price, action, dwell_ms, customer_id, anon_id")
    .gte("created_at", since)
    .limit(20000);
  const ids = [...new Set((swipes ?? []).map((s) => s.product_id))];
  const { data: products } = ids.length
    ? await supabase.from("products").select("id, brand, model, colorway").in("id", ids.slice(0, 1000))
    : { data: [] as { id: string; brand: string; model: string; colorway: string | null }[] };
  const byId = new Map((products ?? []).map((p) => [p.id, p]));
  const rows: SwipeLike[] = (swipes ?? []).map((s) => ({
    product_id: s.product_id,
    brand: byId.get(s.product_id)?.brand ?? "Unknown",
    size: s.size,
    condition: s.condition,
    shown_price: s.shown_price != null ? Number(s.shown_price) : null,
    action: s.action,
    dwell_ms: s.dwell_ms,
  }));
  const people = new Set((swipes ?? []).map((s) => s.customer_id ?? s.anon_id)).size;
  const identified = new Set((swipes ?? []).filter((s) => s.customer_id).map((s) => s.customer_id)).size;
  const demand = styleDemand(rows).slice(0, 40);
  const gap = brandConditionGap(rows);
  const curves = demand
    .filter((d) => d.swipes >= 8)
    .slice(0, 8)
    .map((d) => ({ d, curve: priceCurve(rows.filter((r) => r.product_id === d.productId)) }))
    .filter((c) => c.curve.length > 1);
  const tasteProducts = await loadTasteProducts(supabase, ids.slice(0, 2000));
  const attrDemand = attributeDemand(
    (swipes ?? []).map((s) => ({ product_id: s.product_id, action: s.action, who: s.customer_id ?? s.anon_id ?? "?" })),
    tasteProducts,
  );
  const winning = attrDemand.filter((a) => a.lift >= 1.1).slice(0, 14);
  const losing = attrDemand.filter((a) => a.lift <= 0.9).slice(-8).reverse();
  const label = (id: string) => {
    const p = byId.get(id);
    return p ? `${p.brand} ${p.model}${p.colorway ? ` "${p.colorway}"` : ""}` : "Unknown";
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Swipe insights</h1>
        <p className="text-sm text-muted-foreground">
          Last 90 days · {rows.length} swipes from {people} people ({identified} with a profile).
        </p>
        <p className="mt-2 rounded-lg bg-secondary px-3 py-2 text-xs text-muted-foreground">
          Swiping costs nothing, so people say yes more easily than they buy. Use this for ranking and alerts; after
          a couple of months, compare with real purchases before setting prices from it.
        </p>
      </div>

      {(winning.length > 0 || losing.length > 0) && (
        <section>
          <h2 className="font-medium text-foreground">What wins across all shoppers</h2>
          <p className="mb-2 text-xs text-muted-foreground">
            Colors, materials, shapes, collabs and stories by yes rate vs the store average. Buy and feature more of
            the left column. Needs 10+ swipes from 3+ people to show.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <AttrTable title="Pulling yeses" rows={winning} />
            <AttrTable title="Getting passed" rows={losing} />
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-2 font-medium text-foreground">Demand by style</h2>
        {demand.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">
            No swipes yet. Share <Link href="/back-room" className="underline">/back-room</Link> on Instagram to get started.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="px-3 py-2 font-medium">Style</th>
                  <th className="px-3 py-2 text-right font-medium">Swipes</th>
                  <th className="px-3 py-2 text-right font-medium">Want</th>
                  <th className="px-3 py-2 text-right font-medium">Hunt</th>
                  <th className="px-3 py-2 text-right font-medium">Yes rate</th>
                  <th className="px-3 py-2 text-right font-medium" title="Looked 2.5s+ then passed: tempted, price too high">
                    Slow passes
                  </th>
                  <th className="px-3 py-2 font-medium">Top sizes (yes)</th>
                </tr>
              </thead>
              <tbody>
                {demand.map((d) => (
                  <tr key={d.productId} className="border-b border-border/60 last:border-0">
                    <td className="px-3 py-2">
                      <Link href={`/admin/products/${d.productId}`} className="text-foreground hover:underline">
                        {label(d.productId)}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.swipes}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.yes - d.hunts}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{d.hunts}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{pct(d.yesRate)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.slowPasses}</td>
                    <td className="px-3 py-2 text-xs tabular-nums text-muted-foreground">
                      {d.topSizes.map((s) => `${s.size} (${s.yes})`).join(", ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {curves.length > 0 && (
        <section>
          <h2 className="mb-2 font-medium text-foreground">Price curves</h2>
          <p className="mb-2 text-xs text-muted-foreground">
            Share of people who&rsquo;d buy at each price shown. Card prices step −10% / list / +10% week to week (the
            same for everyone), so these fill in over time.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {curves.map(({ d, curve }) => (
              <div key={d.productId} className="rounded-xl border border-border bg-card p-3">
                <p className="mb-2 truncate text-sm font-medium text-foreground">{label(d.productId)}</p>
                <ul className="space-y-1 text-xs">
                  {curve.map((pt) => (
                    <li key={pt.price} className="flex items-center gap-2">
                      <span className="w-14 shrink-0 tabular-nums text-muted-foreground">{usd(pt.price)}</span>
                      <span className="h-2 flex-1 rounded bg-secondary">
                        <span className="block h-2 rounded bg-primary" style={{ width: `${Math.round(pt.yesRate * 100)}%` }} />
                      </span>
                      <span className="w-20 shrink-0 text-right tabular-nums text-foreground">
                        {pct(pt.yesRate)} <span className="text-muted-foreground">of {pt.swipes}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {gap.length > 0 && (
        <section>
          <h2 className="mb-2 font-medium text-foreground">Used vs new, by brand</h2>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="px-3 py-2 font-medium">Brand</th>
                  <th className="px-3 py-2 text-right font-medium">New: yes rate</th>
                  <th className="px-3 py-2 text-right font-medium">Used: yes rate</th>
                  <th className="px-3 py-2 text-right font-medium">Avg &ldquo;yes&rdquo; price new</th>
                  <th className="px-3 py-2 text-right font-medium">Avg &ldquo;yes&rdquo; price used</th>
                  <th className="px-3 py-2 text-right font-medium">Used needs to be</th>
                </tr>
              </thead>
              <tbody>
                {gap.map((g) => (
                  <tr key={g.brand} className="border-b border-border/60 last:border-0">
                    <td className="px-3 py-2 text-foreground">{g.brand}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {pct(g.newYesRate)} <span className="text-xs text-muted-foreground">({g.newSwipes})</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {pct(g.usedYesRate)} <span className="text-xs text-muted-foreground">({g.usedSwipes})</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{usd(g.avgNewYesPrice)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{usd(g.avgUsedYesPrice)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {g.impliedDiscount == null ? "—" : `${Math.round(g.impliedDiscount * 100)}% cheaper`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function AttrTable({ title, rows }: { title: string; rows: AttributeDemand[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr className="border-b border-border">
            <th className="px-3 py-2 font-medium">{title}</th>
            <th className="px-3 py-2 text-right font-medium">Swipes</th>
            <th className="px-3 py-2 text-right font-medium">Yes rate</th>
            <th className="px-3 py-2 text-right font-medium">vs avg</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={4} className="px-3 py-3 text-xs text-muted-foreground">
                Nothing stands out yet.
              </td>
            </tr>
          ) : (
            rows.map((a) => (
              <tr key={a.feature} className="border-b border-border/60 last:border-0">
                <td className="px-3 py-2 text-foreground">
                  {a.label} <span className="text-xs text-muted-foreground">· {a.dimLabel.toLowerCase()}</span>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{a.swipes}</td>
                <td className="px-3 py-2 text-right tabular-nums">{pct(a.yesRate)}</td>
                <td className="px-3 py-2 text-right tabular-nums">×{a.lift.toFixed(2)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
