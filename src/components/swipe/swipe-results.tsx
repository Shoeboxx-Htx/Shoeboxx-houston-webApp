"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BellRing, Heart, Share2, Sparkles, Store } from "lucide-react";
import { getResultsAction, type ResultItem, type SwipeResults as Results, type TastePick } from "@/lib/actions/swipe";
import type { SwipeKind } from "@/lib/swipe/deck-rules";
import { ProductImage } from "@/components/product/product-image";
import { pairName } from "@/lib/product-name";

const usd = (n: number) => `$${n.toLocaleString()}`;

const KIND_WORD: Record<SwipeKind, string> = { shoes: "shoes", clothing: "clothing" };

export function SwipeResults({
  exhausted,
  current,
  onKeepSwiping,
  onSwitch,
  onChangeSizes,
}: {
  /** Nothing left to show under their current picks. */
  exhausted: boolean;
  current: SwipeKind[];
  onKeepSwiping: () => void;
  onSwitch: (kind: SwipeKind) => void;
  onChangeSizes: () => void;
}) {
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
        <p className="font-display text-xs uppercase tracking-[0.3em] text-gold">Your picks</p>
        <p className="mt-2 text-sm text-muted-foreground">{data.swiped} looked at so far</p>
        {exhausted ? (
          <div className="mx-auto mt-4 max-w-sm space-y-3 rounded-xl border border-border p-4">
            <p className="text-sm text-foreground">
              That&rsquo;s everything in {current.map((k) => KIND_WORD[k]).join(" and ")} in your size for now. New pairs
              come in all the time.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {(current.length === 1 ? [current[0] === "shoes" ? ("clothing" as const) : ("shoes" as const)] : []).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => onSwitch(k)}
                    className="rounded-md border border-gold/40 px-4 py-2 text-sm text-gold"
                  >
                    Look at {KIND_WORD[k]} instead
                  </button>
                ))}
              <Link href="/shop" className="rounded-md border border-border px-4 py-2 text-sm text-foreground">
                Shop everything
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={onKeepSwiping}
              className="rounded-md border border-gold/40 px-4 py-2 text-sm text-gold"
            >
              Keep going
            </button>
            <button type="button" onClick={onChangeSizes} className="rounded-md border border-border px-4 py-2 text-sm text-foreground">
              Change sizes or category
            </button>
          </div>
        )}
      </header>

      <section className="space-y-3">
        <SectionTitle icon={<Store className="size-4" />} title="Here now, in your size" />
        {inStock.length ? (
          <>
            <p className="text-sm text-muted-foreground">You said you&rsquo;d buy these, and they&rsquo;re here now.</p>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {inStock.map((u) => (
                <li key={u.unitId}>
                  <Link href={`/product/${u.slug}`} className="block overflow-hidden rounded-xl border border-border/60 bg-card hover:border-gold/40">
                    <ProductImage path={u.image} alt={pairName(u)} brand={u.brand} label={u.model} sizes="200px" />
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
            Nothing you picked is here in your size right now. Tap &ldquo;Tell me when it&rsquo;s in my size&rdquo; on a
            pair and we&rsquo;ll email you first.
          </p>
        )}
      </section>

      {data.picks.length > 0 && <PicksSection picks={data.picks} />}

      <TasteSection data={data} />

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
              <ProductImage path={p.image} alt={pairName(p)} brand={p.brand} label={p.model} sizes="56px" />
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
  if (!insights.length && !identity.traits.length) return null;
  const imageUrl = `/api/taste-card?${new URLSearchParams({ t: "", b: identity.traits.join(",") }).toString()}`;

  const share = async () => {
    try {
      const blob = await (await fetch(imageUrl)).blob();
      const file = new File([blob], "my-shoeboxx-taste.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "My taste", text: "My Shoeboxx taste, so far" });
        return;
      }
    } catch {
      /* fall through to opening the image */
    }
    window.open(imageUrl, "_blank", "noopener");
  };

  return (
    <section className="space-y-3 rounded-2xl border border-border/60 bg-card/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-foreground">So far, you seem to like</h2>
        {identity.traits.length > 0 && (
          <button type="button" onClick={share} className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-gold">
            <Share2 className="size-3.5" /> Share
          </button>
        )}
      </div>
      {identity.traits.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {identity.traits.map((t) => (
            <span key={t} className="rounded-full border border-gold/40 px-2.5 py-1 text-xs text-gold">
              {t}
            </span>
          ))}
        </div>
      )}
      {insights.length > 0 && (
        <ul className="space-y-2">
          {insights.map((i) => (
            <li key={i.key} className="text-sm">
              <span className="text-foreground">{i.title}.</span> <span className="text-muted-foreground">{i.body}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-muted-foreground">Just a guess from what you&rsquo;ve looked at. It gets sharper the more you look.</p>
    </section>
  );
}

function PicksSection({ picks }: { picks: TastePick[] }) {
  return (
    <section className="space-y-3">
      <SectionTitle icon={<Sparkles className="size-4" />} title="You might also like" />
      <p className="text-sm text-muted-foreground">In your size, here now.</p>
      <ul className="grid grid-cols-2 gap-3">
        {picks.map((u) => (
          <li key={u.unitId}>
            <Link href={`/product/${u.slug}`} className="block overflow-hidden rounded-xl border border-border/60 bg-card hover:border-gold/40">
              <ProductImage path={u.image} alt={pairName(u)} brand={u.brand} label={u.model} sizes="240px" />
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
