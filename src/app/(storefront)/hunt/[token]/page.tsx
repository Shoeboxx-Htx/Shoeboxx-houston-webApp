import { NO_TASTE_TAGS } from "@/lib/taste/observations";
import type { Metadata } from "next";
import Link from "next/link";
import { Clock } from "lucide-react";
import { loadOffer } from "@/lib/hunt/matching";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ProductView } from "@/components/product/product-view";
import type { ProductWithUnits } from "@/lib/domain/product";
import { EarlyAccessCountdown } from "@/components/hunt/early-access-countdown";

export const metadata: Metadata = { title: "Hunt List early access", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

function Message({ title, body, href, cta }: { title: string; body: string; href: string; cta: string }) {
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center">
      <h1 className="font-display text-3xl uppercase text-foreground">{title}</h1>
      <p className="mt-3 text-muted-foreground">{body}</p>
      <Link
        href={href}
        className="mt-8 inline-block rounded-md border border-gold/40 px-5 py-2.5 font-display text-sm uppercase tracking-widest text-gold hover:bg-gold/10"
      >
        {cta}
      </Link>
    </div>
  );
}

/**
 * Private early-access page from a Hunt List email. While the window is open
 * this is the only place the pair can be bought.
 */
export default async function HuntOfferPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const offer = await loadOffer(token);
  if (!offer) {
    return <Message title="Link not found" body="This early-access link isn't valid." href="/shop" cta="Shop the rack" />;
  }

  const admin = createSupabaseAdminClient();
  const [{ data: product }, { data: unit }] = await Promise.all([
    admin
      .from("products")
      .select("id, created_at, brand, model, colorway, category, style_code, retail_price, description, tags, slug, hero_images, status, featured, comeback_price_new, comeback_price_used")
      .eq("id", offer.productId)
      .maybeSingle(),
    admin
      .from("units")
      .select("id, created_at, product_id, size, condition_grade, condition_notes, unit_photos, asking_price, status")
      .eq("id", offer.unitId)
      .maybeSingle(),
  ]);

  if (!product || !unit || product.status !== "live") {
    return <Message title="It's gone" body="This pair isn't available anymore." href="/shop" cta="Shop the rack" />;
  }
  if (unit.status === "sold") {
    return (
      <Message
        title="Someone beat you to it"
        body="Another Hunt List member paid first. You're still on the list for the next one."
        href="/account"
        cta="See my Hunt List"
      />
    );
  }
  if (offer.expired) {
    return (
      <Message
        title="Early access ended"
        body="Members-only time is over and the pair is now open to everyone, if it's still there."
        href={`/product/${product.slug}`}
        cta="See the pair"
      />
    );
  }

  const view: ProductWithUnits = {
    ...NO_TASTE_TAGS,
    ...product,
    units: [
      {
        id: unit.id,
        created_at: unit.created_at,
        product_id: unit.product_id,
        size: unit.size,
        condition_grade: unit.condition_grade,
        condition_notes: unit.condition_notes,
        unit_photos: unit.unit_photos,
        status: unit.status === "available" ? "available" : unit.status,
        asking_price: unit.status === "available" ? Number(unit.asking_price) : null,
      },
    ],
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-16">
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-gold/30 bg-gold/5 px-4 py-3">
        <Clock className="size-4 text-gold" />
        <p className="text-sm text-foreground">
          <span className="font-display uppercase tracking-widest text-gold">Hunt List early access.</span>{" "}
          Only people hunting this pair can see it until <EarlyAccessCountdown until={offer.expiresAt} />. First to
          pay gets it.
        </p>
      </div>
      {unit.status === "available" ? (
        <ProductView product={view} huntToken={token} />
      ) : (
        <p className="text-center text-muted-foreground">
          Someone is checking out with this pair right now. If they don&rsquo;t finish, it comes back here within 30
          minutes.
        </p>
      )}
    </div>
  );
}
