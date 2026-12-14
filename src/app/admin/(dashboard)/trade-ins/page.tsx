import { requirePermission } from "@/lib/auth/profile";
import { getTradeInBoard } from "@/lib/queries/trade-ins";
import { TradeInList } from "@/components/admin/credit/trade-in-list";
import { CounterTradeIn, WaitingOffers } from "@/components/admin/credit/trade-in-start";
import { TRADE_IN_CREDIT_BONUS, TRADE_IN_STATUS_LABELS } from "@/lib/constants";

export const dynamic = "force-dynamic";

function usd(n: number | null) {
  return n == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

/**
 * Trade-ins: offers from the website (and walk-ins) -> send an offer with a
 * store-credit bonus -> customer picks cash or credit -> pair dropped off.
 */
export default async function TradeInsPage() {
  await requirePermission("manage_credit");
  const { open, recent, waiting } = await getTradeInBoard();

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Trade-ins</h1>
        <p className="text-sm text-muted-foreground">
          Make an offer, the customer picks cash or store credit (+{Math.round(TRADE_IN_CREDIT_BONUS * 100)}%), then
          tap Received when they drop it off. Credit lands on their account right away.
        </p>
      </div>

      <WaitingOffers offers={waiting} />
      <CounterTradeIn />

      {open.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
          No open trade-ins.
        </p>
      ) : (
        <TradeInList items={open} />
      )}

      {recent.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="mb-2 text-sm font-medium text-foreground">Recently closed</h2>
          <ul className="divide-y divide-border text-sm">
            {recent.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0 truncate">
                  <span className="text-foreground">{t.contact.name ?? "Walk-in"}</span>
                  <span className="text-muted-foreground">
                    {" "}· {[t.brand, t.model, t.size].filter(Boolean).join(" ") || t.item_text}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {TRADE_IN_STATUS_LABELS[t.status]}
                  {t.status === "completed" &&
                    ` · ${t.choice === "credit" ? `credit ${usd(t.credit_offer)}` : `cash ${usd(t.cash_offer)}`}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
