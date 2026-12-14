import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { getStripe } from "@/lib/stripe";
import { formatUsd } from "@/components/product/price";

export const metadata: Metadata = {
  title: "Order confirmed",
  robots: { index: false },
};

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string; paid?: string }>;
}) {
  const { session_id, paid } = await searchParams;
  const paidWithCredit = paid === "credit";

  let summary: {
    email: string | null;
    amount: number | null;
    item: string | null;
    paid: boolean;
  } | null = null;

  if (session_id) {
    try {
      const session = await getStripe().checkout.sessions.retrieve(session_id, {
        expand: ["line_items"],
      });
      const line = session.line_items?.data[0];
      summary = {
        email: session.customer_details?.email ?? null,
        amount: session.amount_total != null ? session.amount_total / 100 : null,
        item: line?.description ?? null,
        paid: session.payment_status === "paid",
      };
    } catch {
      summary = null;
    }
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-24 text-center">
      <CheckCircle2 className="size-14 text-gold" />
      <h1 className="mt-6 font-display text-4xl uppercase leading-none text-foreground">
        You copped it
      </h1>
      <p className="mt-4 text-muted-foreground">
        {paidWithCredit
          ? "Paid with your store credit — this one's yours. We'll email you when it's ready for pickup; bring a photo ID."
          : summary?.paid
          ? "Payment confirmed — this one's yours. It's officially off the board."
          : "Thanks for your order. We're finalizing the payment confirmation now."}
      </p>

      {summary && (
        <div className="mt-8 w-full rounded-xl border border-border/60 bg-card/40 p-5 text-left">
          {summary.item && (
            <Row label="Item" value={summary.item} />
          )}
          {summary.amount != null && (
            <Row label="Total" value={formatUsd(summary.amount)} gold />
          )}
          {summary.email && <Row label="Receipt to" value={summary.email} />}
        </div>
      )}

      <p className="mt-6 max-w-sm text-sm text-muted-foreground">
        A confirmation email is on its way with the details. We&rsquo;ll follow up
        with shipping info shortly.
      </p>

      <Link
        href="/shop"
        className="mt-8 rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black hover:opacity-90"
      >
        Keep shopping
      </Link>
    </div>
  );
}

function Row({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border/40 py-2 last:border-0">
      <span className="text-xs uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <span
        className={`text-sm ${gold ? "price font-semibold tabular-nums text-gold" : "text-foreground"}`}
      >
        {value}
      </span>
    </div>
  );
}
