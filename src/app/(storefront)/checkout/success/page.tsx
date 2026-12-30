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
    /** Finished checkout with a payment method that settles later. */
    processing: boolean;
    kind: "hold" | "in_store" | "order";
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
        paid: session.payment_status === "paid" || session.payment_status === "no_payment_required",
        processing: session.status === "complete" && session.payment_status === "unpaid",
        kind:
          session.metadata?.type === "hold"
            ? "hold"
            : session.metadata?.channel === "in_store"
              ? "in_store"
              : "order",
      };
    } catch {
      summary = null;
    }
  }

  // Opened without a real, finished payment: don't claim they bought anything.
  if (!paidWithCredit && !summary?.paid && !summary?.processing) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-24 text-center">
        <h1 className="font-display text-4xl uppercase leading-none text-foreground">No payment here yet</h1>
        <p className="mt-4 text-muted-foreground">
          We don&rsquo;t see a finished payment for this page. If you just paid, your confirmation email is the proof,
          and your order shows in your account. Questions? Message us.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            href="/shop"
            className="rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black hover:opacity-90"
          >
            Back to the shop
          </Link>
          <Link
            href="/contact"
            className="rounded-md border border-border px-6 py-3 font-display text-sm uppercase tracking-widest text-foreground hover:bg-secondary"
          >
            Contact us
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-24 text-center">
      <CheckCircle2 className="size-14 text-gold" />
      <h1 className="mt-6 font-display text-4xl uppercase leading-none text-foreground">
        {summary?.kind === "hold" ? "It's on hold" : "You copped it"}
      </h1>
      <p className="mt-4 text-muted-foreground">
        {summary?.kind === "hold"
          ? "Deposit paid — we're holding the pair for you. Check your email for the details and how long we'll hold it."
          : summary?.kind === "in_store"
            ? "Paid — show this screen at the counter and it's yours."
            : paidWithCredit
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

      {summary?.kind !== "in_store" && summary?.kind !== "hold" && (
        <p className="mt-6 max-w-sm text-sm text-muted-foreground">
          A confirmation email is on its way with the details. We&rsquo;ll follow up
          with shipping or pickup info shortly.
        </p>
      )}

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
