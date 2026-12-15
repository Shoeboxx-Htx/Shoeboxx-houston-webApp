import Link from "next/link";
import { redirect } from "next/navigation";
import { can, getMyProfile } from "@/lib/auth/profile";
import { registerLookup } from "@/lib/personalize/register";
import { SEGMENT_META, agoText } from "@/lib/customers/segments";
import { formatPhone } from "@/lib/customers/phone";
import { availableUnits, productTitle } from "@/lib/domain/product";
import { normalizeSize } from "@/lib/sizes";

export const dynamic = "force-dynamic";

const usd = (n: number) => `$${Math.round(n).toLocaleString()}`;

/**
 * Counter lookup by phone (or email / name): VIP status, sizes, favorite
 * brands, last purchase, what they're hunting, and in-stock pairs to pull.
 * Open to staff who can sell (mark_sold) or manage customers. Spend and the
 * full profile link are for manage_customers only.
 */
export default async function RegisterLookupPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await getMyProfile();
  if (!can(me, "mark_sold") && !can(me, "manage_customers")) redirect("/admin");
  const full = can(me, "manage_customers");
  const { q } = await searchParams;
  const cards = q ? await registerLookup(q, { showSpend: full }) : [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Register lookup</h1>
        <p className="text-sm text-muted-foreground">
          Ask for their phone number. You&rsquo;ll see their sizes, favorite brands, last purchase and what to pull.
        </p>
      </div>

      <form action="/admin/register" method="get" className="flex gap-2">
        <input
          name="q"
          type="search"
          inputMode="tel"
          autoFocus
          defaultValue={q ?? ""}
          placeholder="Phone (or last 4), email or name"
          className="w-full max-w-md rounded-md border border-input bg-background px-3 py-3 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
        <button className="rounded-md bg-primary px-5 py-2 text-sm font-medium text-primary-foreground">Look up</button>
      </form>

      {q && cards.length === 0 && (
        <div className="rounded-xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
          No one with that. {full && <Link href="/admin/customers" className="underline">Add them as a customer</Link>}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {cards.map((c) => {
          const vip = c.segments.includes("vip");
          const sizes = [...c.shoeSizes, ...c.apparelSizes];
          return (
            <section key={c.id} className="space-y-4 rounded-xl border border-border bg-card p-4">
              <header className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-semibold text-foreground">
                    {c.name || formatPhone(c.phone) || c.email || "Customer"}
                    {vip && (
                      <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 align-middle text-xs font-bold text-amber-600">
                        VIP
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[formatPhone(c.phone), c.email].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  {c.segments
                    .filter((s) => s !== "vip")
                    .map((s) => (
                      <span key={s} title={SEGMENT_META[s].hint} className="rounded bg-secondary px-1.5 py-0.5 text-[11px]">
                        {SEGMENT_META[s].label}
                      </span>
                    ))}
                </div>
              </header>

              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Sizes</dt>
                  <dd className="font-medium tabular-nums">{sizes.join(", ") || "Not saved — ask"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Bought</dt>
                  <dd className="tabular-nums">
                    {c.purchases} {c.purchases === 1 ? "pair" : "pairs"}
                    {c.spend != null && c.purchases > 0 ? ` · ${usd(c.spend)}` : ""}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-muted-foreground">Taste</dt>
                  <dd>
                    {c.taste.summary}
                    {c.taste.brands.length > 0 && (
                      <span className="block text-xs text-muted-foreground">
                        {c.taste.brands.map((b) => b.label).join(" · ")}
                      </span>
                    )}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-muted-foreground">Last purchase</dt>
                  <dd>
                    {c.lastPurchase
                      ? `${c.lastPurchase.title} (size ${c.lastPurchase.size}), ${agoText(c.lastPurchase.at)}`
                      : "Nothing yet"}
                  </dd>
                </div>
                {c.openHunts.length > 0 && (
                  <div className="col-span-2">
                    <dt className="text-xs text-muted-foreground">Hunting</dt>
                    <dd className="text-sm">
                      {c.openHunts.map((h, i) => (
                        <span key={i} className="mr-2 inline-block">
                          {h.title}
                          {h.size ? ` (${h.size})` : ""}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
              </dl>

              {c.pull.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    In stock in their size
                  </p>
                  <ul className="divide-y divide-border/60 text-sm">
                    {c.pull.map((p) => {
                      const mySizes = [...c.shoeSizes, ...c.apparelSizes].map(normalizeSize);
                      const units = availableUnits(p).filter(
                        (u) => p.category === "accessories" || mySizes.includes(normalizeSize(u.size)),
                      );
                      return (
                        <li key={p.id} className="flex items-center justify-between gap-2 py-1.5">
                          <Link href={`/admin/products/${p.id}`} className="hover:underline">
                            {productTitle(p)}
                          </Link>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                            {units.map((u) => `${u.size} · ${usd(u.asking_price)}`).join(", ")}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {full && (
                <Link href={`/admin/customers/${c.id}`} className="inline-block text-sm text-primary hover:underline">
                  Full profile
                </Link>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
