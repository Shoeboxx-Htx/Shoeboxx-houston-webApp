import Link from "next/link";
import { Wallet } from "lucide-react";
import { formatUsd } from "@/components/product/price";
import { CREDIT_REASON_LABELS } from "@/lib/constants";
import type { CreditBalance } from "@/lib/credit/ledger";
import type { CreditLedgerRow } from "@/lib/types/database-commerce";
import { shopTime } from "@/lib/shop-time";

/** Account page: store credit balance + recent movements. */
export function StoreCreditCard({
  balance,
  history,
  timeZone,
}: {
  balance: CreditBalance;
  history: CreditLedgerRow[];
  timeZone: string;
}) {
  const shown = history.filter((h) => h.status !== "void").slice(0, 10);
  return (
    <section className="mt-10" id="store-credit">
      <h2 className="mb-3 flex items-center gap-2 font-display text-lg uppercase text-foreground">
        <Wallet className="size-4 text-gold" /> Store credit
      </h2>
      <div className="rounded-lg border border-border/60 bg-card/40 p-4">
        <p className="price text-3xl font-semibold tabular-nums text-gold">
          {formatUsd(balance.postedCents / 100, true)}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Spend it on any pair, online or in the store. It&rsquo;s applied at checkout automatically.
        </p>
        {balance.pendingInCents > 0 && (
          <p className="mt-2 text-sm text-foreground">
            +{formatUsd(balance.pendingInCents / 100, true)} on the way — added when we receive your trade-in.
          </p>
        )}
        {balance.postedCents === 0 && balance.pendingInCents === 0 && (
          <p className="mt-2 text-sm text-muted-foreground">
            Trade in a pair and take store credit for{" "}
            <Link href="/sell" className="text-gold hover:underline">more than cash</Link>.
          </p>
        )}
        {shown.length > 0 && (
          <ul className="mt-4 divide-y divide-border/60 border-t border-border/60 text-sm">
            {shown.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate text-muted-foreground">
                  {shopTime(h.created_at, timeZone)} · {CREDIT_REASON_LABELS[h.reason]}
                  {h.status === "pending" && " (pending)"}
                </span>
                <span
                  className={
                    "tnum shrink-0 font-medium " + (h.amount_cents > 0 ? "text-gold" : "text-foreground")
                  }
                >
                  {h.amount_cents > 0 ? "+" : "−"}
                  {formatUsd(Math.abs(h.amount_cents) / 100, true)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
