import type { Metadata } from "next";
import Link from "next/link";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hashOfferToken, isOfferToken } from "@/lib/trade-ins/tokens";
import { TRADE_IN_CREDIT_BONUS } from "@/lib/constants";
import { shopAddressLine } from "@/lib/shop";
import { getShopSettings } from "@/lib/shop-settings";
import { TradeOfferAnswer } from "@/components/trade-in/trade-offer-answer";

export const metadata: Metadata = { title: "Your trade-in offer", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

function Message({ title, body }: { title: string; body: string }) {
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center">
      <h1 className="font-display text-3xl uppercase text-foreground">{title}</h1>
      <p className="mt-3 text-muted-foreground">{body}</p>
      <Link
        href="/sell"
        className="mt-8 inline-block rounded-md border border-gold/40 px-5 py-2.5 font-display text-sm uppercase tracking-widest text-gold hover:bg-gold/10"
      >
        Sell or trade a pair
      </Link>
    </div>
  );
}

/** Private page from a trade-in offer email: take cash or store credit. */
export default async function TradeOfferPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isOfferToken(token)) return <Message title="Link not found" body="This offer link isn't valid." />;

  const { data: t } = await createSupabaseAdminClient()
    .from("trade_ins")
    .select("status, item_text, brand, model, size, condition_grade, cash_offer, credit_offer, note, expires_at, choice")
    .eq("token_hash", hashOfferToken(token))
    .maybeSingle();
  if (!t) return <Message title="Link not found" body="This offer link isn't valid anymore. Reply to our email or DM us." />;

  const expired = t.status === "expired" || (t.status === "offered" && !!t.expires_at && new Date(t.expires_at) < new Date());
  if (t.status === "canceled") return <Message title="Offer withdrawn" body="This offer was withdrawn. DM us if you still want to sell." />;
  if (expired) return <Message title="Offer expired" body="This offer has expired — reply to our email or DM us for a fresh number." />;

  const item = [t.brand, t.model].filter(Boolean).join(" ") || t.item_text || "Your pair";
  const shop = await getShopSettings();
  const address = shopAddressLine(shop);

  return (
    <div className="mx-auto max-w-lg px-4 py-16">
      <p className="font-display text-xs uppercase tracking-[0.25em] text-muted-foreground">Trade-in offer</p>
      <h1 className="mt-2 font-display text-3xl uppercase leading-tight text-foreground">{item}</h1>
      {(t.size || t.condition_grade) && (
        <p className="mt-1 text-muted-foreground">
          {[t.size && `Size ${t.size}`, t.condition_grade].filter(Boolean).join(" · ")}
        </p>
      )}
      {t.note && <p className="mt-4 whitespace-pre-wrap text-sm text-foreground">{t.note}</p>}

      <TradeOfferAnswer
        token={token}
        status={t.status}
        choice={t.choice}
        cash={t.cash_offer != null ? Number(t.cash_offer) : null}
        credit={t.credit_offer != null ? Number(t.credit_offer) : null}
        bonusPct={Math.round(TRADE_IN_CREDIT_BONUS * 100)}
      />

      <div className="mt-8 rounded-lg border border-border/60 bg-card/40 p-4 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">How it works</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Pick cash or store credit here.</li>
          <li>
            Drop the pair off at {shop.name}
            {address ? ` (${address})` : ` in ${shop.city}`}
            {shop.hours ? `, ${shop.hours}` : ""}. Bring a photo ID.
          </li>
          <li>
            We check it in person and pay you on the spot. Store credit lands in your account right away — sign in with
            this email to spend it online or in the store.
          </li>
        </ol>
        {t.expires_at && t.status === "offered" && (
          <p className="mt-3 text-xs">
            Offer good until {new Date(t.expires_at).toLocaleDateString("en-US", { timeZone: shop.timezone, month: "long", day: "numeric" })}.
            The final number depends on the pair matching the photos.
          </p>
        )}
      </div>
    </div>
  );
}
