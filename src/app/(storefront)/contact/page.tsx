import type { Metadata } from "next";
import Link from "next/link";
import { Mail, MapPin, Clock } from "lucide-react";
import { InquiryForm } from "@/components/storefront/inquiry-form";
import { InstagramGlyph } from "@/components/brand/icons";
import { getShopSettings } from "@/lib/shop-settings";
import { shopAddressLine } from "@/lib/shop";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Get in touch with Shoeboxx Houston. Questions on a pair, store visits, or anything else — we reply fast.",
};

export default async function ContactPage() {
  const shop = await getShopSettings();
  const address = shopAddressLine(shop);
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <header className="max-w-2xl">
        <h1 className="font-display text-4xl uppercase leading-none text-foreground sm:text-5xl">
          Contact
        </h1>
        <p className="mt-4 text-muted-foreground">
          Questions on a pair, a hold, or a store visit? Send a note or slide
          into the DMs — we&rsquo;re quick to respond.
        </p>
      </header>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_1.3fr]">
        <div className="space-y-6">
          <InfoRow icon={MapPin} title="Location">
            {address ?? shop.cityLabel}
            {shop.phone && (
              <>
                <br />
                <a href={`tel:${shop.phone}`} className="hover:text-gold">
                  {shop.phone}
                </a>
              </>
            )}
            {!address && (
              <>
                <br />
                <span className="text-muted-foreground">
                  Visits by appointment — message us for the address.
                </span>
              </>
            )}
          </InfoRow>
          <InfoRow icon={Clock} title="Hours">
            {shop.hours || "Message us for current hours — we move with the drops."}
          </InfoRow>
          <InfoRow icon={Mail} title="Email">
            <a href={`mailto:${shop.email}`} className="hover:text-gold">
              {shop.email}
            </a>
          </InfoRow>
          <InfoRow icon={InstagramGlyph} title="Instagram">
            <Link
              href={(shop.instagramUrl ?? "/contact")}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-gold"
            >
              {(shop.instagramHandle ?? "Instagram")}
            </Link>
          </InfoRow>
        </div>

        <div className="rounded-2xl border border-border/60 bg-card/30 p-6 sm:p-8">
          <InquiryForm variant="contact" />
        </div>
      </div>
    </div>
  );
}

function InfoRow({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-gold" />
      <div>
        <h2 className="font-display text-sm uppercase tracking-widest text-foreground">
          {title}
        </h2>
        <p className="mt-1 text-sm text-foreground/90">{children}</p>
      </div>
    </div>
  );
}
