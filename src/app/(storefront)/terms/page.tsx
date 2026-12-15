import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, type LegalSection } from "@/components/storefront/legal-page";
import { CONDITION_GRADES, CONDITION_META, LEGAL, RESERVATION_MINUTES } from "@/lib/constants";
import { getSiteUrl } from "@/lib/env";
import { getShopSettings } from "@/lib/shop-settings";
import type { ShopSettings } from "@/lib/shop";

export async function generateMetadata(): Promise<Metadata> {
  const shop = await getShopSettings();
  return {
  title: "Terms of Sale",
  description: `The terms that apply when you buy from ${shop.name}: condition grades, shipping, pre-orders, and our all-sales-final policy.`,
  alternates: { canonical: `${getSiteUrl()}/terms` },
  };
}

/*
 * Business promises (ship time, pickup hold, report window, authenticity
 * guarantee, governing law) come from LEGAL in src/lib/constants.ts so the
 * owner can adjust them in one place. Bump LEGAL.lastUpdated on any change.
 */

const days = (n: number, unit = "day") => `${n} ${unit}${n === 1 ? "" : "s"}`;

function buildSections(shop: ShopSettings): LegalSection[] {
  const mail = <a href={`mailto:${shop.email}`}>{shop.email}</a>;
  const auth = LEGAL.authenticityGuaranteeDays;

  const sections: LegalSection[] = [
    {
      id: "agreement",
      title: "Using our shop",
      body: (
        <p>
          These terms apply whenever you buy from {shop.name} online, pre-order a drop, or use
          our website. By placing an order you agree to them, along with our{" "}
          <Link href="/privacy">Privacy Policy</Link>. You must be at least 18, or have a parent
          or guardian&rsquo;s permission, to buy from us.
        </p>
      ),
    },
    {
      id: "condition",
      title: "Items & condition grades",
      body: (
        <>
          <p>
            Most of what we sell is <strong>one-of-one</strong>: a single pair in a single size.
            Every pre-owned item is inspected in person, graded, and photographed as the actual
            item you&rsquo;ll receive, including any flaws. Each listing shows its grade:
          </p>
          <ul>
            {CONDITION_GRADES.map((g) => (
              <li key={g}>
                <strong>{CONDITION_META[g].label}</strong> — {CONDITION_META[g].meaning}
              </li>
            ))}
          </ul>
          <p>
            Please review the photos and condition notes before you buy. Colors can look slightly
            different from screen to screen, and original boxes and accessories are included only
            when the listing says so.
          </p>
        </>
      ),
    },
  ];

  if (auth != null) {
    sections.push({
      id: "authenticity",
      title: "Authenticity",
      body: (
        <p>
          We only sell items we believe are authentic. If you believe an item you bought from us
          isn&rsquo;t authentic, email {mail} within {days(auth)} of delivery. If a reputable
          third-party authentication service confirms it isn&rsquo;t authentic, return it in the
          condition you received it and we&rsquo;ll refund the full price, including shipping.
        </p>
      ),
    });
  }

  sections.push(
    {
      id: "pricing",
      title: "Prices & payment",
      body: (
        <>
          <p>
            Prices are in US dollars. Any applicable sales tax and shipping charges are shown at
            checkout before you pay. Payments are processed securely by Stripe.
          </p>
          <p>
            When you start checkout, we hold the item for you for {RESERVATION_MINUTES} minutes.
            If you don&rsquo;t finish paying in that time, the hold is released and someone else
            can buy it.
          </p>
          <p>
            We work hard to list prices and details accurately. If an item is listed at an
            obviously wrong price or with a clear error in its description, we may cancel the
            order and refund you in full.
          </p>
        </>
      ),
    },
    {
      id: "orders",
      title: "Your order",
      body: (
        <>
          <p>
            Your order is confirmed once payment goes through and you receive a confirmation
            email. Because items are one-of-one, in the rare case two people pay for the same
            item at the same moment, only the first payment can be filled — the other is{" "}
            <strong>refunded in full automatically</strong>.
          </p>
          <p>
            If we can&rsquo;t fulfill your order for any other reason (for example, an item is
            damaged before it ships), we&rsquo;ll let you know and refund you in full.
          </p>
        </>
      ),
    },
    {
      id: "shipping",
      title: "Shipping",
      body: (
        <>
          <ul>
            <li>We currently ship to addresses in the United States only.</li>
            <li>
              Orders ship within {days(LEGAL.shipWithinBusinessDays, "business day")} of payment.
              If we can&rsquo;t meet that, we&rsquo;ll tell you and give you the option to cancel
              for a full refund.
            </li>
            <li>
              When your order ships, we&rsquo;ll email you the carrier and tracking number. You can
              also see it on your <Link href="/account">account page</Link> if you were signed in
              when you ordered.
            </li>
            <li>
              Please make sure your shipping address is correct at checkout. Email us right away
              if it isn&rsquo;t — once a package ships, we may not be able to change it.
            </li>
            <li>
              If your package is lost or arrives damaged, email {mail} within{" "}
              {days(LEGAL.reportProblemDays)} of the delivery date (or expected delivery date) with
              your order number and photos of any damage. We&rsquo;ll work with the carrier to
              make it right.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "preorders",
      title: "Pre-orders & drops",
      body: (
        <ul>
          <li>
            Pre-orders are <strong>paid in full</strong> when you place them and are{" "}
            <strong>picked up in store</strong> in {shop.cityLabel}. They don&rsquo;t ship.
          </li>
          <li>
            Release dates come from the brands and can change. We&rsquo;ll contact you using the
            email or phone number from your order when your pair is ready.
          </li>
          <li>
            Bring your order confirmation email and a photo ID that matches the order name. We
            hold pre-orders for {days(LEGAL.preorderPickupHoldDays)} after we tell you they&rsquo;re
            ready. If we can&rsquo;t reach you and you don&rsquo;t pick up in that time, we may
            cancel the pre-order and refund you to your original payment method.
          </li>
          <li>
            If a release is cancelled or we can&rsquo;t get your size, we&rsquo;ll refund you in
            full.
          </li>
        </ul>
      ),
    },
    {
      id: "holds",
      title: "Holds and in-store purchases",
      body: (
        <ul>
          {shop.holdsEnabled && (
            <li>
              You can pay a deposit on a product page to hold a pair for pickup for{" "}
              {days(shop.holdHours, "hour")}. The deposit counts toward the price when you pick it up.
              If you don&rsquo;t pick it up before the hold ends, the pair goes back on sale and the
              deposit is <strong>not refunded</strong>.
            </li>
          )}
          <li>
            In store you can pay on your own phone by scanning the payment code we show you, by card,
            or in cash. Sales tax is added at the register. Give us a phone number or email if you want
            a receipt; we use it only for your receipt and your purchase history, not for marketing.
          </li>
        </ul>
      ),
    },
    {
      id: "final",
      title: "All sales final",
      body: (
        <>
          <p>
            <strong>All sales are final. We don&rsquo;t accept returns or exchanges</strong>,
            including for sizing or a change of mind, because every item is one-of-one and
            described in detail before you buy.
          </p>
          <p>The only exceptions — where we&rsquo;ll make it right with a refund — are:</p>
          <ul>
            <li>
              We sent the wrong item, or the item is materially different from its listing (for
              example, damage that wasn&rsquo;t shown or described). Email {mail} within{" "}
              {days(LEGAL.reportProblemDays)} of delivery with your order number and photos.
            </li>
            {auth != null && <li>The item isn&rsquo;t authentic (see Authenticity above).</li>}
            <li>We cancel or can&rsquo;t fulfill your order or pre-order.</li>
          </ul>
          <p>
            Refunds go back to your original payment method. Your bank may take 5–10 business days
            to show it. Nothing in these terms limits any rights you have under the law that
            can&rsquo;t be waived.
          </p>
          <p>
            If there&rsquo;s a problem with an order, please contact us before disputing the charge
            with your bank — it&rsquo;s almost always faster to sort it out directly.
          </p>
        </>
      ),
    },
    {
      id: "accounts",
      title: "Accounts",
      body: (
        <p>
          You&rsquo;re responsible for keeping your password secure and for activity on your
          account. Let us know right away at {mail} if you think someone else has accessed it. We
          may suspend accounts that are used for fraud or abuse.
        </p>
      ),
    },
    {
      id: "sell",
      title: "Selling or trading with us",
      body: (
        <p>
          Sending us a sell or trade offer through the <Link href="/sell">Sell to Us</Link> page
          doesn&rsquo;t commit you or us to anything. Any deal is final only once we&rsquo;ve
          inspected the item in person and we both agree on terms. You confirm that anything you
          offer us is authentic and yours to sell. Store credit from a trade never expires and
          works online and in store. A trade offer we send you is open for a limited time because
          prices change; once you accept it, the credit is yours to keep.
        </p>
      ),
    },
    {
      id: "site",
      title: "Our website",
      body: (
        <p>
          Product photos, text, and branding on this site belong to {shop.name} or the brands
          that own them, and you can&rsquo;t copy them for commercial use without permission.
          Brand names and logos belong to their owners; we&rsquo;re an independent reseller and
          aren&rsquo;t affiliated with or endorsed by the brands we sell unless we say so.
        </p>
      ),
    },
    {
      id: "liability",
      title: "Limits of liability",
      body: (
        <p>
          To the fullest extent the law allows, our total responsibility for any claim related to
          an order is limited to the amount you paid for that order, and we aren&rsquo;t liable
          for indirect or consequential losses. This doesn&rsquo;t limit liability that can&rsquo;t
          be limited by law.
        </p>
      ),
    },
    {
      id: "law",
      title: "Governing law & changes",
      body: (
        <>
          <p>
            These terms are governed by the laws of the State of {LEGAL.governingState}. Any
            dispute will be handled in the state or federal courts located in{" "}
            {LEGAL.governingCounty}, {LEGAL.governingState}, unless the law gives you the right to
            bring it elsewhere.
          </p>
          <p>
            We may update these terms from time to time; the date at the top shows the latest
            version. The terms in effect when you placed your order apply to that order.
          </p>
          <p>
            Questions? Email {mail} or message us on Instagram at{" "}
            <a href={(shop.instagramUrl ?? "/contact")} target="_blank" rel="noopener noreferrer">
              {(shop.instagramHandle ?? "Instagram")}
            </a>
            .
          </p>
        </>
      ),
    },
  );

  return sections;
}

export default async function TermsPage() {
  const shop = await getShopSettings();
  return (
    <LegalPage
      title="Terms of Sale"
      lastUpdated={LEGAL.lastUpdated}
      intro={
        <p>
          The short version: items are one-of-one and described honestly, you pay up front, we
          ship within the US, pre-orders are picked up in store, and{" "}
          <strong className="text-foreground">all sales are final</strong> — except when we got
          something wrong. The details are below.
        </p>
      }
      sections={buildSections(shop)}
      related={{ href: "/privacy", label: "Privacy Policy" }}
    />
  );
}
