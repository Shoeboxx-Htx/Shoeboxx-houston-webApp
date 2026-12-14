"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BellRing, Heart, Share2, Store } from "lucide-react";
import { getResultsAction, type ResultItem, type SwipeResults as Results } from "@/lib/actions/swipe";
import type { TasteReport } from "@/lib/swipe/report";
import { ProductImage } from "@/components/product/product-image";

const usd = (n: number) => `$${n.toLocaleString()}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

const STANCE_SHORT: Record<TasteReport["condition"]["stance"], string> = {
  new_only: "New only",
  used_ok: "Clean used OK",
  prefers_used: "Loves a used deal",
  unknown: "",
};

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

  const { report, inStock, notify, liked } = data;

  return (
    <div className="mx-auto w-full max-w-xl space-y-10">
      <header className="text-center">
        <p className="font-display text-xs uppercase tracking-[0.3em] text-gold">Your results</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {report.totals.swiped} swiped · {report.totals.yes} yes · {report.totals.notify} notify me ·{" "}
          {report.totals.passed} passed
        </p>
        <div className="mt-4 flex justify-center gap-2">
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

      <TasteSection report={report} />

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

function TasteSection({ report }: { report: TasteReport }) {
  const brandsForCard = report.brands.slice(0, 3).map((b) => b.brand);
  const band = report.price.band;
  const priceText = band ? (band.low === band.high ? `~$${band.low}` : `$${band.low}–${band.high}`) : "";
  const imageUrl = `/api/taste-card?${new URLSearchParams({
    b: brandsForCard.join(","),
    p: priceText,
    v: STANCE_SHORT[report.condition.stance],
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

  const enough = report.totals.swiped >= 5;

  return (
    <section className="space-y-5 rounded-2xl border border-gold/30 bg-card/40 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl uppercase text-foreground">Your taste</h2>
          <p className="text-xs text-muted-foreground">Based only on what you swiped here.</p>
        </div>
        {enough && brandsForCard.length > 0 && (
          <button
            type="button"
            onClick={share}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-gold/40 px-3 py-1.5 text-xs text-gold"
          >
            <Share2 className="size-3.5" /> Share
          </button>
        )}
      </div>

      <ul className="space-y-1.5">
        {report.headlines.map((h) => (
          <li key={h} className="text-sm text-foreground">
            {h}
          </li>
        ))}
      </ul>

      {enough && (
        <div className="grid gap-5 sm:grid-cols-2">
          {report.brands.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Brands you said yes to</h3>
              <ul className="space-y-1.5">
                {report.brands.map((b) => (
                  <li key={b.brand} className="text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="text-foreground">{b.brand}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {b.yes} of {b.seen}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-secondary">
                      <div className="h-full rounded-full bg-gold" style={{ width: `${b.pct}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-4">
            {report.models.length > 0 && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Top models</h3>
                <ol className="list-inside list-decimal text-sm text-foreground">
                  {report.models.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ol>
              </div>
            )}

            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Price</h3>
              <p className="text-sm text-foreground">
                {band ? (
                  <>
                    Sweet spot <span className="price">{priceText}</span>
                    {report.price.topYes != null && (
                      <>
                        {" "}
                        · highest yes <span className="price">{usd(report.price.topYes)}</span>
                      </>
                    )}
                    {report.price.passAbove != null && (
                      <>
                        {" "}
                        · mostly pass above <span className="price">{usd(report.price.passAbove)}</span>
                      </>
                    )}
                  </>
                ) : (
                  "Not enough priced swipes yet."
                )}
              </p>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">New vs used</h3>
              <p className="text-sm text-foreground">
                {report.condition.newSeen > 0 && (
                  <>
                    New: yes to {pct(report.condition.newYes / report.condition.newSeen)}
                    {report.condition.usedSeen > 0 ? " · " : ""}
                  </>
                )}
                {report.condition.usedSeen > 0 && <>Used: yes to {pct(report.condition.usedYes / report.condition.usedSeen)}</>}
              </p>
            </div>

            {report.colors.length > 0 && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Colors</h3>
                <p className="text-sm text-foreground">{report.colors.map((c) => c.color).join(" · ")}</p>
              </div>
            )}

            {report.categories.length > 1 && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Shoes vs clothing</h3>
                <p className="text-sm text-foreground">
                  {report.categories.map((c) => `${c.label}: ${c.yes} of ${c.seen}`).join(" · ")}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
