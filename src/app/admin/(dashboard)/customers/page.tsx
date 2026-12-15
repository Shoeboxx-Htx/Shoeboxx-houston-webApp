import Link from "next/link";
import { requirePermission } from "@/lib/auth/profile";
import { listCustomers } from "@/lib/queries/customers";
import { SEGMENTS, SEGMENT_META, agoText, type Segment } from "@/lib/customers/segments";
import { formatPhone } from "@/lib/customers/phone";
import { AddCustomerForm } from "@/components/admin/customers/add-customer-form";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

function usd(n: number) {
  return `$${Math.round(n).toLocaleString()}`;
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; segment?: string }>;
}) {
  await requirePermission("manage_customers");
  const { q, segment } = await searchParams;
  const seg = SEGMENTS.includes(segment as Segment) ? (segment as Segment) : undefined;
  const customers = await listCustomers({ q: q?.slice(0, 80), segment: seg });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Customers</h1>
          <p className="text-sm text-muted-foreground">
            Everyone who bought, signed up, joined the Hunt List or swiped. Look someone up by phone at the register.
          </p>
        </div>
        <AddCustomerForm />
      </div>

      <form action="/admin/customers" method="get" className="flex gap-2">
        {seg && <input type="hidden" name="segment" value={seg} />}
        <input
          name="q"
          type="search"
          defaultValue={q ?? ""}
          placeholder="Phone, email or name"
          className="w-full max-w-md rounded-md border border-input bg-background px-3 py-2.5 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
        <button className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Find</button>
      </form>

      <nav className="flex flex-wrap gap-1.5" aria-label="Segments">
        <Link
          href={`/admin/customers${q ? `?q=${encodeURIComponent(q)}` : ""}`}
          className={cn(
            "rounded-full border px-3 py-1 text-xs",
            !seg ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          Everyone
        </Link>
        {SEGMENTS.map((s) => (
          <Link
            key={s}
            title={SEGMENT_META[s].hint}
            href={`/admin/customers?segment=${s}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className={cn(
              "rounded-full border px-3 py-1 text-xs",
              seg === s ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {SEGMENT_META[s].label}
          </Link>
        ))}
      </nav>
      {seg && <p className="text-xs text-muted-foreground">{SEGMENT_META[seg].hint}.</p>}

      {customers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">
          {q ? "No one matches that. Add them with “New customer”." : "No customers here yet."}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="px-3 py-2 font-medium">Customer</th>
                <th className="px-3 py-2 font-medium">Sizes</th>
                <th className="px-3 py-2 font-medium">Segments</th>
                <th className="px-3 py-2 text-right font-medium">Bought</th>
                <th className="px-3 py-2 text-right font-medium">Spend</th>
                <th className="px-3 py-2 text-right font-medium">Last bought</th>
                <th className="px-3 py-2 text-right font-medium">Last seen</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id} className="border-b border-border/60 last:border-0">
                  <td className="px-3 py-2">
                    <Link href={`/admin/customers/${c.id}`} className="font-medium text-foreground hover:underline">
                      {c.full_name || c.email || formatPhone(c.phone) || "Customer"}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {[c.full_name ? c.email : null, formatPhone(c.phone)].filter(Boolean).join(" · ")}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs tabular-nums">{c.shoe_sizes.join(", ") || "—"}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {c.segments.map((s) => (
                        <span key={s} className="rounded bg-secondary px-1.5 py-0.5 text-[11px]">
                          {SEGMENT_META[s].label}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{c.purchases}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{usd(c.spend)}</td>
                  <td className="px-3 py-2 text-right text-xs text-muted-foreground">{agoText(c.last_purchase_at)}</td>
                  <td className="px-3 py-2 text-right text-xs text-muted-foreground">{agoText(c.last_seen_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Showing up to 500, most recently active first. Search to narrow it down.</p>
    </div>
  );
}
