import Link from "next/link";
import { requirePermission } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CREDIT_REASON_LABELS } from "@/lib/constants";
import { formatPhone } from "@/lib/customers/phone";
import { getShopSettings } from "@/lib/shop-settings";
import { shopTime } from "@/lib/shop-time";

export const dynamic = "force-dynamic";

function usd(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

/**
 * Store credit overview: what the store owes in credit (a liability), who
 * holds it, and every recent movement. Issue or spend credit from a
 * customer's page.
 */
export default async function CreditPage() {
  await requirePermission("manage_credit");
  const { timezone: tz } = await getShopSettings();
  const supabase = await createSupabaseServerClient();

  const [{ data: balances }, { data: recent }] = await Promise.all([
    supabase.from("credit_balances").select("*").order("posted_cents", { ascending: false }).limit(500),
    supabase
      .from("credit_ledger")
      .select("id, created_at, customer_id, amount_cents, reason, status, note, order_id")
      .order("created_at", { ascending: false })
      .limit(60),
  ]);

  const rows = balances ?? [];
  const owed = rows.reduce((s, r) => s + Number(r.posted_cents), 0);
  const pendingIn = rows.reduce((s, r) => s + Number(r.pending_in_cents), 0);
  const holders = rows.filter((r) => Number(r.posted_cents) > 0);

  const ids = [...new Set([...holders.slice(0, 100).map((r) => r.customer_id), ...(recent ?? []).map((r) => r.customer_id)])];
  const { data: people } = ids.length
    ? await createSupabaseAdminClient().from("customers").select("id, full_name, email, phone").in("id", ids)
    : { data: [] };
  const who = new Map((people ?? []).map((p) => [p.id, p]));
  const name = (id: string) => {
    const p = who.get(id);
    return p?.full_name || p?.email || (p?.phone ? formatPhone(p.phone) : "Customer");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Store credit</h1>
        <p className="text-sm text-muted-foreground">
          Credit is money the store owes customers. Give or spend credit from a customer&rsquo;s page; trade-in credit
          lands when the pair is received.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Credit outstanding" value={usd(owed)} hint="Owed to customers (spendable now)" />
        <Stat label="Trade-in credit pending" value={usd(pendingIn)} hint="Accepted offers, pair not dropped off yet" />
        <Stat label="Customers holding credit" value={String(holders.length)} />
      </div>

      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className="mb-2 text-sm font-medium text-foreground">Balances</h2>
        {holders.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody holds store credit yet.</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {holders.slice(0, 100).map((r) => (
              <li key={r.customer_id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/admin/customers/${r.customer_id}`} className="min-w-0 truncate text-foreground hover:underline">
                  {name(r.customer_id)}
                </Link>
                <span className="tnum shrink-0 font-medium">{usd(Number(r.posted_cents))}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className="mb-2 text-sm font-medium text-foreground">Recent movements</h2>
        {(recent ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {(recent ?? []).map((e) => (
              <li key={e.id} className={"flex items-center justify-between gap-3 py-2 " + (e.status === "void" ? "opacity-40" : "")}>
                <span className="min-w-0 truncate">
                  <span className="text-muted-foreground">{shopTime(e.created_at, tz, "dateTime")} · </span>
                  <Link href={`/admin/customers/${e.customer_id}`} className="text-foreground hover:underline">
                    {name(e.customer_id)}
                  </Link>
                  <span className="text-muted-foreground">
                    {" "}· {CREDIT_REASON_LABELS[e.reason]}
                    {e.status !== "posted" && ` · ${e.status}`}
                    {e.note ? ` · ${e.note}` : ""}
                  </span>
                </span>
                <span className="tnum shrink-0">
                  {e.amount_cents > 0 ? "+" : "−"}
                  {usd(Math.abs(e.amount_cents))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="price mt-1 text-2xl font-semibold tabular-nums text-foreground">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
