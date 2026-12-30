import Link from "next/link";
import { notFound } from "next/navigation";
import { can, getMyProfile, requirePermission } from "@/lib/auth/profile";
import { getCreditBalance, getCreditHistory } from "@/lib/credit/ledger";
import { CustomerCreditPanel } from "@/components/admin/credit/customer-credit-panel";
import { getCustomerProfile } from "@/lib/queries/customers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  SEGMENT_META,
  agoText,
  nextPurchaseDue,
  purchaseRhythmDays,
} from "@/lib/customers/segments";
import { formatPhone } from "@/lib/customers/phone";
import { HUNT_CONDITION_LABELS } from "@/lib/constants";
import { CustomerEditor } from "@/components/admin/customers/customer-editor";
import { CustomerNotes } from "@/components/admin/customers/customer-notes";
import { AdminAddHunt } from "@/components/admin/customers/admin-add-hunt";
import { TasteProfileCard } from "@/components/admin/customers/taste-profile";
import { pairTitle } from "@/lib/product-name";
import { getShopSettings } from "@/lib/shop-settings";
import { shopTime } from "@/lib/shop-time";

export const dynamic = "force-dynamic";

function usd(n: number) {
  return `$${Math.round(n).toLocaleString()}`;
}

const STANCE: Record<string, string> = {
  new_only: "Deadstock only",
  used_ok: "Clean used is fine",
  prefers_used: "Leans toward used deals",
  unknown: "Not enough data yet",
};

function Bars({ items }: { items: { label: string; pct: number }[] }) {
  if (items.length === 0) return <p className="text-xs text-muted-foreground">Not enough activity yet.</p>;
  return (
    <ul className="space-y-1.5">
      {items.map((b) => (
        <li key={b.label} className="text-xs">
          <div className="flex justify-between gap-2">
            <span className="truncate text-foreground">{b.label}</span>
            <span className="tabular-nums text-muted-foreground">{b.pct}</span>
          </div>
          <div className="mt-0.5 h-1.5 rounded bg-secondary">
            <div className="h-1.5 rounded bg-primary" style={{ width: `${Math.max(4, b.pct)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("manage_customers");
  const { id } = await params;
  const { timezone: tz } = await getShopSettings();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const profile = await getCustomerProfile(id);
  if (!profile) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: products } = await supabase
    .from("products")
    .select("id, brand, model, colorway")
    .in("status", ["live", "archived"])
    .order("brand")
    .limit(1000);

  const s = profile.summary;
  const [credit, creditHistory, me] = await Promise.all([
    getCreditBalance(s.id),
    getCreditHistory(s.id, 100),
    getMyProfile(),
  ]);
  const canCredit = can(me, "manage_credit");
  const rhythm = purchaseRhythmDays(s);
  const due = nextPurchaseDue(s);
  const topBrand = profile.deep?.playbook.archetypes[0] ?? profile.taste.brands[0]?.label;
  const registerLine = [
    ...s.segments.filter((x) => x === "vip").map(() => "VIP"),
    s.shoe_sizes.join("/") || null,
    topBrand ?? null,
    s.last_purchase_at ? `last bought ${agoText(s.last_purchase_at)}` : "hasn't bought yet",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link href="/admin/customers" className="text-xs text-muted-foreground hover:text-foreground">
          ← Customers
        </Link>
        <h1 className="mt-1 font-display text-2xl uppercase tracking-wide text-foreground">
          {s.full_name || s.email || formatPhone(s.phone) || "Customer"}
        </h1>
        <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
          {s.email && <span className="break-all">{s.email}</span>}
          {s.phone && <span className="whitespace-nowrap">{formatPhone(s.phone)}</span>}
          <span>
            Customer since {shopTime(s.created_at, tz)} ({s.source.replace("_", " ")})
            {s.user_id ? " · has an account" : ""}
          </span>
        </p>
        <p className="mt-2 rounded-lg bg-secondary px-3 py-2 text-sm font-medium text-foreground">{registerLine}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {s.segments.map((seg) => (
            <span key={seg} title={SEGMENT_META[seg].hint} className="rounded bg-primary/10 px-2 py-0.5 text-xs text-foreground">
              {SEGMENT_META[seg].label}
            </span>
          ))}
          <span className="rounded border border-border px-2 py-0.5 text-xs text-muted-foreground">
            Email {s.email_opt_in ? "opted in" : "not opted in"}
          </span>
          <span className="rounded border border-border px-2 py-0.5 text-xs text-muted-foreground">
            Texts {s.sms_opt_in ? "opted in" : "not opted in"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Purchases", value: `${s.purchases}`, sub: `${s.online_purchases} online · ${s.in_store_purchases} in store` },
          { label: "Lifetime spend", value: usd(s.spend), sub: s.purchases ? `avg ${usd(s.spend / s.purchases)}` : "—" },
          {
            label: "Buys every",
            value: rhythm ? `${rhythm} days` : "—",
            sub: due ? `next due ${shopTime(due, tz)}` : "needs 2+ purchases",
          },
          { label: "Views, 30 days", value: `${s.views_30d}`, sub: `last seen ${agoText(s.last_seen_at)}` },
        ].map((t) => (
          <div key={t.label} className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">{t.label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{t.value}</p>
            <p className="text-[11px] text-muted-foreground">{t.sub}</p>
          </div>
        ))}
      </div>

      <TasteProfileCard deep={profile.deep} />

      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className="font-medium text-foreground">Activity mix (raw counts)</h2>
        <p className="text-sm text-muted-foreground">
          {profile.taste.summary} · from {profile.taste.signals} signals (views, sizes picked, checkouts, Hunt List,
          swipes, purchases)
        </p>
        <div className="mt-4 grid gap-6 sm:grid-cols-3">
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Brands</p>
            <Bars items={profile.taste.brands} />
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Models</p>
            <Bars items={profile.taste.models} />
          </div>
          <div className="space-y-3 text-sm">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Price comfort</p>
              <p className="tabular-nums text-foreground">
                {profile.taste.priceBand
                  ? `${usd(profile.taste.priceBand.low)}–${usd(profile.taste.priceBand.high)}`
                  : "Not enough data yet"}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Used vs new</p>
              <p className="text-foreground">{STANCE[profile.taste.usedStance]}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Swipes</p>
              <p className="tabular-nums text-foreground">
                {profile.swipes.total} · {profile.swipes.likes} want · {profile.swipes.hunts} hunt ·{" "}
                {profile.swipes.passes} pass
              </p>
              {profile.swipes.slowPasses > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  {profile.swipes.slowPasses} slow passes (tempted, but the price was high)
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="mb-2 font-medium text-foreground">Purchases</h2>
          {profile.purchases.length === 0 ? (
            <p className="text-sm text-muted-foreground">None yet.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {profile.purchases.map((p) => (
                <li key={p.unitId} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-foreground">
                    {p.title} <span className="text-muted-foreground">· {p.size} · {p.grade}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {p.channel === "in_store" ? "store" : "online"} · {p.soldAt ? shopTime(p.soldAt, tz) : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="mb-2 font-medium text-foreground">Hunt List</h2>
          {profile.hunts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Not hunting anything.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {profile.hunts.map((h) => (
                <li key={h.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-foreground">
                    {h.label}{" "}
                    <span className="text-muted-foreground">
                      · {h.size ?? "any size"} · {HUNT_CONDITION_LABELS[h.conditionPref as "any" | "new" | "used"] ?? h.conditionPref}
                      {h.maxPrice ? ` · max ${usd(h.maxPrice)}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {h.status} · {h.source.replace("_", " ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <AdminAddHunt
            customerId={s.id}
            products={(products ?? []).map((p) => ({
              id: p.id,
              label: pairTitle(p),
            }))}
            defaultSize={s.shoe_sizes[0]}
          />
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="mb-2 font-medium text-foreground">Activity</h2>
          {profile.events.length === 0 ? (
            <p className="text-sm text-muted-foreground">No activity logged yet.</p>
          ) : (
            <ul className="max-h-96 space-y-1 overflow-y-auto text-xs">
              {profile.events.map((e) => (
                <li key={e.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-foreground">
                    {e.label}
                    {e.size ? <span className="text-muted-foreground"> · {e.size}</span> : null}
                  </span>
                  <span className="shrink-0 text-muted-foreground">{shopTime(e.at, tz, "dateTime")}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-4">
          <CustomerCreditPanel
            customerId={s.id}
            postedCents={credit.postedCents}
            spendableCents={credit.spendableCents}
            pendingInCents={credit.pendingInCents}
            entries={creditHistory.map((e) => ({
              id: e.id,
              at: e.created_at,
              cents: e.amount_cents,
              reason: e.reason,
              status: e.status,
              note: e.note,
              orderId: e.order_id,
            }))}
            canEdit={canCredit}
          />
          <CustomerNotes customerId={s.id} notes={profile.notes} />
          <CustomerEditor
            customer={{
              id: s.id,
              fullName: s.full_name,
              phone: s.phone,
              shoeSizes: s.shoe_sizes,
              apparelSizes: s.apparel_sizes,
              emailOptIn: s.email_opt_in,
              smsOptIn: s.sms_opt_in,
            }}
          />
          {profile.consents.length > 0 && (
            <div className="rounded-xl border border-border bg-card p-4">
              <h2 className="mb-2 text-sm font-medium text-foreground">Consent log</h2>
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                {profile.consents.map((c, i) => (
                  <li key={i}>
                    {shopTime(c.at, tz, "dateTime")} · {c.channel} {c.granted ? "opted in" : "opted out"} (by {c.actor})
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
