import type { Metadata } from "next";
import { verifyUnsubscribe } from "@/lib/email/unsubscribe";
import { UnsubscribeForm } from "@/components/storefront/unsubscribe-form";
import { getShopSettings } from "@/lib/shop-settings";

export const metadata: Metadata = {
  title: "Unsubscribe",
  robots: { index: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

/**
 * Footer link from marketing emails. Opening the page changes nothing (email
 * link scanners open links); the visitor confirms with one click. No sign-in.
 */
export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ e?: string; t?: string }>;
}) {
  const { e, t } = await searchParams;
  const email = verifyUnsubscribe(e, t);
  const shop = await getShopSettings();

  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="mb-2 font-display text-3xl uppercase text-foreground">Unsubscribe</h1>
      {email && e && t ? (
        <>
          <p className="mb-8 text-sm text-muted-foreground">
            Stop marketing emails (drops, deals, news) to{" "}
            <span className="text-foreground">{email}</span>? Order and shipping emails still
            come through.
          </p>
          <UnsubscribeForm e={e} t={t} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          This unsubscribe link is invalid or incomplete. Email{" "}
          <a href={`mailto:${shop.email}?subject=Unsubscribe`} className="text-gold hover:underline">
            {shop.email}
          </a>{" "}
          and we&rsquo;ll remove you right away.
        </p>
      )}
    </div>
  );
}
