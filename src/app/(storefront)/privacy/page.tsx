import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, type LegalSection } from "@/components/storefront/legal-page";
import { LEGAL } from "@/lib/constants";
import { getSiteUrl } from "@/lib/env";
import { getShopSettings } from "@/lib/shop-settings";
import type { ShopSettings } from "@/lib/shop";

export async function generateMetadata(): Promise<Metadata> {
  const shop = await getShopSettings();
  return {
  title: "Privacy Policy",
  description: `How ${shop.name} collects, uses, and protects your information.`,
  alternates: { canonical: `${getSiteUrl()}/privacy` },
  };
}

/*
 * Written to match what the site actually does (see src/lib/actions/*, the
 * Stripe webhook, and src/lib/email/*). If you add analytics, ads pixels, or a
 * new vendor, update "What we collect" / "Who we share it with" and bump
 * LEGAL.lastUpdated.
 */

function buildSections(shop: ShopSettings): LegalSection[] {
  const mail = <a href={`mailto:${shop.email}`}>{shop.email}</a>;
  return [
  {
    id: "collect",
    title: "What we collect",
    body: (
      <>
        <p>We only collect what we need to run the shop:</p>
        <ul>
          <li>
            <strong>When you buy online:</strong> your name, email, phone number, and shipping
            address, plus what you bought and what you paid. Payment is handled by Stripe — we
            never see or store your full card number.
          </li>
          <li>
            <strong>When you pre-order a drop:</strong> your email, phone number, the size you
            picked, and payment status, so we can contact you for pickup.
          </li>
          <li>
            <strong>When you create an account:</strong> your email and password. Passwords are
            stored securely hashed by our authentication provider; we can&rsquo;t read them.
          </li>
          <li>
            <strong>When you join the Hunt List or drop alerts:</strong> your email, the pair and
            size you want, the condition you&rsquo;ll take and the most you&rsquo;d pay.
          </li>
          <li>
            <strong>Your sizes and preferences:</strong> sizes you save, and opt-ins for emails or
            texts (with the date you opted in).
          </li>
          <li>
            <strong>How you use the site:</strong> pairs you view, sizes you pick, searches, and
            your picks in the Back Room (including how long you looked at a card). Before you
            sign up this is tied to a random ID in a cookie, not to you; when you give us your
            email it joins your profile. Browsers that send a Global Privacy Control signal
            aren&rsquo;t tracked this way.
          </li>
          <li>
            <strong>In the store:</strong> if you give staff your phone number or email at the
            register, the purchase is saved to your profile.
          </li>
          <li>
            <strong>When you contact us or send a sell/trade offer:</strong> your name, email,
            phone number if you give it, and whatever you write in the message.
          </li>
          <li>
            <strong>Automatically:</strong> our hosting provider keeps standard server logs (such
            as IP address, browser type, and pages requested) for security and troubleshooting.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies",
    body: (
      <>
        <p>
          We use first-party cookies to keep you signed in, to remember you after you give us your
          email, and a random visitor ID so your browsing and swipes can personalize the shop.
          We don&rsquo;t use advertising cookies, tracking pixels, or third-party analytics, and
          we don&rsquo;t follow you around the web.
        </p>
        <p>
          Stripe may set its own cookies on its checkout page to process your payment and prevent
          fraud — see{" "}
          <a href="https://stripe.com/privacy" target="_blank" rel="noopener noreferrer">
            Stripe&rsquo;s privacy policy
          </a>
          .
        </p>
      </>
    ),
  },
  {
    id: "use",
    title: "How we use it",
    body: (
      <ul>
        <li>To process and ship your order, or hold your pre-order for pickup.</li>
        <li>
          To send messages about your purchase — order confirmations, shipping and tracking
          updates, pickup notices, and password resets.
        </li>
        <li>To answer your questions and respond to sell/trade offers.</li>
        <li>
          We use your swipes, browsing and purchases to personalize alerts and recommendations
          (for example, putting pairs in your size first). Everyone sees the same prices.
        </li>
        <li>
          Marketing emails and texts only if you opted in, and we keep them rare. Alerts like
          &ldquo;new in my size&rdquo; stay off until you turn them on. Every email has an
          unsubscribe link; reply STOP to any text. We never sell or share our customer list.
        </li>
        <li>To tell you when a pair you&rsquo;re waiting on comes back in your size.</li>
        <li>
          To send drop alerts and promotions — only if you signed up or bought from us, and you
          can unsubscribe at any time.
        </li>
        <li>To prevent fraud, keep the site secure, and meet legal and tax obligations.</li>
      </ul>
    ),
  },
  {
    id: "share",
    title: "Who we share it with",
    body: (
      <>
        <p>
          <strong>We don&rsquo;t sell your personal information</strong>, and we don&rsquo;t share
          it for advertising. We share it only with the service providers that run the shop for
          us, and only what each one needs:
        </p>
        <ul>
          <li>
            <strong>Stripe</strong> — payment processing and fraud prevention.
          </li>
          <li>
            <strong>Supabase</strong> — our database and account sign-in.
          </li>
          <li>
            <strong>Resend</strong> — delivering our emails.
          </li>
          <li>
            <strong>Vercel</strong> — hosting the website.
          </li>
          <li>
            <strong>Shipping carriers</strong> (such as USPS, UPS, or FedEx) — your name and
            address to deliver your order.
          </li>
        </ul>
        <p>
          We may also disclose information if the law requires it, to protect our rights or
          customers (for example, to investigate fraud), or as part of a sale or transfer of the
          business.
        </p>
      </>
    ),
  },
  {
    id: "email",
    title: "Marketing emails",
    body: (
      <p>
        Every marketing email has an <strong>unsubscribe</strong> link at the bottom — one click
        and you&rsquo;re off the list for good. You can also email {mail}. You&rsquo;ll still get
        messages about orders you place, since those aren&rsquo;t marketing.
      </p>
    ),
  },
  {
    id: "retention",
    title: "How long we keep it",
    body: (
      <p>
        We keep order and payment records for as long as we need them for tax, accounting, and
        legal purposes. Account information is kept until you ask us to delete your account.
        Messages and offers you send us are kept as long as they&rsquo;re useful for following
        up, then deleted.
      </p>
    ),
  },
  {
    id: "choices",
    title: "Your choices",
    body: (
      <>
        <p>
          You can ask us to show you, correct, or delete the personal information we have about
          you by emailing {mail}. We&rsquo;ll respond within 45 days. We may need to keep some
          records (like past orders) where the law requires it, and we may ask you to confirm
          your identity first.
        </p>
        <p>
          Signed in? You can see your orders and change your password on your{" "}
          <Link href="/account">account page</Link>.
        </p>
      </>
    ),
  },
  {
    id: "security",
    title: "Security",
    body: (
      <p>
        We use encrypted connections (HTTPS), keep payment details with Stripe, and limit who on
        our team can see customer information. No system is perfectly secure, but we work to
        protect your information and will notify you if a breach affects it, as the law requires.
      </p>
    ),
  },
  {
    id: "children",
    title: "Children",
    body: (
      <p>
        Our site isn&rsquo;t directed to children under 13, and we don&rsquo;t knowingly collect
        their information. If you think a child has given us personal information, email {mail}{" "}
        and we&rsquo;ll delete it.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes & contact",
    body: (
      <>
        <p>
          If we change this policy, we&rsquo;ll update the date at the top of this page. For
          significant changes, we&rsquo;ll give notice on the site or by email.
        </p>
        <p>
          Questions? Email {mail} or message us on Instagram at{" "}
          <a href={(shop.instagramUrl ?? "/contact")} target="_blank" rel="noopener noreferrer">
            {(shop.instagramHandle ?? "Instagram")}
          </a>
          . {shop.name} is based in {shop.cityLabel}.
        </p>
      </>
    ),
  },
  ];
}

export default async function PrivacyPage() {
  const shop = await getShopSettings();
  const sections = buildSections(shop);
  return (
    <LegalPage
      title="Privacy Policy"
      lastUpdated={LEGAL.lastUpdated}
      intro={
        <p>
          This policy explains what information {shop.name}{" "}(&ldquo;we&rdquo;) collects when you
          use our website or buy from us, how we use it, and the choices you have. The short
          version: we collect only what we need to sell and ship you sneakers, we never sell your
          data, and you can unsubscribe from marketing any time.
        </p>
      }
      sections={sections}
      related={{ href: "/terms", label: "Terms of Sale" }}
    />
  );
}
