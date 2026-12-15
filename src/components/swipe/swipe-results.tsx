"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BellRing, Heart, Share2, Sparkles, Store } from "lucide-react";
import { getResultsAction, type ResultItem, type SwipeResults as Results, type TastePick } from "@/lib/actions/swipe";
import { ProductImage } from "@/components/product/product-image";

const usd = (n: number) => `$${n.toLocaleString()}`;

export function SwipeResults({ onKeepSwiping, onChangeSizes }: { onKeepSwiping: () => void; onChangeSizes: () => void }) {
  const [data, setData] = useState<Results | null>(null);

  useEffect(() => {
    let live = true;
    getResultsAction().then((r) => {
      if (live) setData(r);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!data) {
    return <div className="mx-auto h-96 w-full max-w-xl animate-pulse rounded-2xl border border-border/60 bg-card/40" />;
  }

  const { inStock, notify, liked } = data;

  return (
    <div className="mx-auto w-full max-w-xl space-y-10">
      <header className="text-center">
        <p className="font-display text-xs uppercase tracking-[0.3em] text-gold">Your results</p>
        <p className="mt-2 text-sm text-muted-foreground">{data.swiped} swiped so far</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={onKeepSwiping}
            className="rounded-md border border-gold/40 px-4 py-2 text-sm text-gold"
          >
            Keep swiping
          </button>
          <button type="button" onClick={onChangeSizes} className="rounded-md border border-border px-4 py-2 text-sm text-foreground">
            Change what I swipe
          </button>
        </div>
      </header>

      <TasteSection data={data} />

      {data.picks.length > 0 && <PicksSection picks={data.picks} />}

      <section className="space-y-3">
        <SectionTitle icon={<Store className="size-4" />} title="At the store in your size" />
        {inStock.length ? (
          <>
            <p className="text-sm text-muted-foreground">Things you said yes to that we have right now.</p>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {inStock.map((u) => (
                <li key={u.unitId}>
                  <Link href={`/product/${u.slug}`} className="block overflow-hidden rounded-xl border border-border/60 bg-card hover:border-gold/40">
                    <ProductImage path={u.image} alt={`${u.brand} ${u.model}`} brand={u.brand} label={u.model} sizes="200px" />
                    <div className="space-y-0.5 p-3">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{u.brand}</p>
                      <p className="line-clamp-1 text-sm font-medium text-foreground">{u.model}</p>
                      <p className="text-xs text-muted-foreground">
                        Size {u.size} · {u.grade}
                      </p>
                      <p className="price text-sm text-foreground">{usd(u.price)}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Nothing you liked is in the store in your sizes right now. Tap Notify me on anything you want and we&rsquo;ll
            email you first when it comes in.
          </p>
        )}
      </section>

      {notify.length > 0 && (
        <section className="space-y-3">
          <SectionTitle icon={<BellRing className="size-4" />} title="We'll email you first" />
          <p className="text-sm text-muted-foreground">
            {data.identified
              ? "When one of these comes in your size, you get an email and 30 minutes to buy it before anyone else."
              : "Add your email (it'll ask as you swipe) so we can tell you when these come in."}
          </p>
          <ItemList items={notify} />
        </section>
      )}

      {liked.length > 0 && (
        <section className="space-y-3">
          <SectionTitle icon={<Heart className="size-4" />} title="You liked these" />
          <p className="text-sm text-muted-foreground">
            Not in the store in your size right now. Open one to get notified when it comes in.
          </p>
          <ItemList items={liked} />
        </section>
      )}

      <p className="text-center text-xs text-muted-foreground">
        Change your sizes and alerts anytime on <Link href="/account" className="text-gold hover:underline">your account</Link>.
      </p>
    </div>
  );
}

function SectionTitle({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <h2 className="flex items-center gap-2 font-display text-xl uppercase text-foreground">
      <span className="text-gold">{icon}</span>
      {title}
    </h2>
  );
}

function ItemList({ items }: { items: ResultItem[] }) {
  return (
    <ul className="divide-y divide-border/60 rounded-xl border border-border/60">
      {items.map((p) => (
        <li key={p.productId}>
          <Link href={`/product/${p.slug}`} className="flex items-center gap-3 p-3 hover:bg-card/60">
            <div className="w-14 shrink-0 overflow-hidden rounded-md">
              <ProductImage path={p.image} alt={`${p.brand} ${p.model}`} brand={p.brand} label={p.model} sizes="56px" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{p.brand}</p>
              <p className="line-clamp-1 text-sm text-foreground">{p.model}</p>
              {p.colorway && <p className="line-clamp-1 text-xs text-muted-foreground">{p.colorway}</p>}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TasteSection({ data }: { data: Results }) {
  const { identity, insights } = data;
  const imageUrl = `/api/taste-card?${new URLSearchParams({
    t: identity.title,
    b: identity.traits.join(","),
  }).toString()}`;

  const share = async () => {
    try {
      const blob = await (await fetch(imageUrl)).blob();
      const file = new File([blob], "my-shoeboxx-taste.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "My taste", text: "My Shoeboxx taste" });
        return;
      }
    } catch {
      /* fall through to opening the image */
    }
    window.open(imageUrl, "_blank", "noopener");
  };

  return (
    <section className="space-y-4 rounded-2xl border border-gold/30 bg-card/40 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Your taste</p>
          <h2 className="font-display text-3xl uppercase leading-tight text-foreground">{identity.title}</h2>
          {identity.traits.length > 0 && (
            <p className="mt-1 text-sm text-muted-foreground">{identity.traits.join(" · ")}</p>
          )}
        </div>
        {insights.length > 0 && (
          <button
            type="button"
            onClick={share}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-gold/40 px-3 py-1.5 text-xs text-gold"
          >
            <Share2 className="size-3.5" /> Share
          </button>
        )}
      </div>

      {insights.length > 0 ? (
        <ul className="space-y-3">
          {insights.map((i) => (
            <li key={i.key}>
              <p className="text-sm font-semibold text-foreground">{i.title}</p>
              <p className="text-sm text-muted-foreground">{i.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          Swipe a few more and we&rsquo;ll tell you something about your taste you didn&rsquo;t know.
        </p>
      )}
    </section>
  );
}

function PicksSection({ picks }: { picks: TastePick[] }) {
  return (
    <section className="space-y-3">
      <SectionTitle icon={<Sparkles className="size-4" />} title="Picked for your taste" />
      <p className="text-sm text-muted-foreground">In your size and at the store now.</p>
      <ul className="grid grid-cols-2 gap-3">
        {picks.map((u) => (
          <li key={u.unitId}>
            <Link href={`/product/${u.slug}`} className="block overflow-hidden rounded-xl border border-border/60 bg-card hover:border-gold/40">
              <ProductImage path={u.image} alt={`${u.brand} ${u.model}`} brand={u.brand} label={u.model} sizes="240px" />
              <div className="space-y-1 p-3">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{u.brand}</p>
                <p className="line-clamp-1 text-sm font-medium text-foreground">{u.model}</p>
                <p className="text-xs text-muted-foreground">
                  Size {u.size} · {u.grade}
                </p>
                <p className="price text-sm text-foreground">{usd(u.price)}</p>
                {u.why.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {u.why.map((w) => (
                      <span key={w} className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">
                        {w}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
