import Link from "next/link";
import type { DeepTaste } from "@/lib/queries/customers";
import type { Evidence } from "@/lib/taste/playbook";
import { chip } from "@/lib/taste/phrases";

/**
 * Staff-only deep taste read for one customer (server component). Shows WHY
 * they say yes, what turns them off, how price and condition move them, how
 * to sell to them, and what to pitch right now. Never rendered to shoppers.
 */

const usd = (n: number) => `$${Math.round(n).toLocaleString()}`;

const CONFIDENCE: Record<DeepTaste["playbook"]["confidence"], string> = {
  none: "no data yet",
  low: "early read: treat as a hunch",
  medium: "solid read",
  high: "strong read",
};

const SENSITIVITY: Record<DeepTaste["playbook"]["price"]["sensitivity"], string> = {
  very: "Very price-sensitive",
  some: "Somewhat price-sensitive",
  low: "Price barely matters",
  unknown: "Not enough priced swipes yet",
};

const CONDITION: Record<DeepTaste["playbook"]["condition"], string> = {
  new_only: "Deadstock only",
  used_ok: "Clean used is fine",
  prefers_used: "Leans toward used deals",
  unknown: "Not enough data yet",
};

function EvidenceList({ items, tone }: { items: Evidence[]; tone: "pos" | "neg" }) {
  if (!items.length) return <p className="text-xs text-muted-foreground">Nothing clear yet.</p>;
  const max = Math.max(...items.map((i) => Math.abs(i.coef)), 0.01);
  return (
    <ul className="space-y-1.5">
      {items.map((e) => (
        <li key={e.feature} className="text-xs">
          <div className="flex justify-between gap-2">
            <span className="truncate text-foreground">{e.label}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">{e.detail}</span>
          </div>
          <div className="mt-0.5 h-1.5 rounded bg-secondary">
            <div
              className={tone === "pos" ? "h-1.5 rounded bg-primary" : "h-1.5 rounded bg-destructive/70"}
              style={{ width: `${Math.max(6, Math.round((Math.abs(e.coef) / max) * 100))}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function TasteProfileCard({ deep }: { deep: DeepTaste | null }) {
  if (!deep) {
    return (
      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className="font-medium text-foreground">Taste profile</h2>
        <p className="text-sm text-muted-foreground">
          No swipes, views or purchases yet. Send them to the Back Room (/back-room) to build one fast.
        </p>
      </section>
    );
  }
  const b = deep.playbook;
  const brand = b.brand;

  return (
    <section className="space-y-5 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-medium text-foreground">Taste profile</h2>
          <p className="text-xs text-muted-foreground">
            From {deep.observations} signals · {CONFIDENCE[b.confidence]} · staff only, never shown to the customer
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {b.archetypes.map((a) => (
            <span key={a} className="rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-foreground">
              {a}
            </span>
          ))}
        </div>
      </div>

      {b.pitch.length > 0 && (
        <div className="rounded-lg bg-secondary/60 p-3">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">How to sell to them</p>
          <ul className="list-disc space-y-1 pl-4 text-sm text-foreground">
            {b.pitch.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">What drives their yes</p>
          {b.drivers.length ? (
            <ul className="space-y-1.5">
              {b.drivers.slice(0, 7).map((d) => (
                <li key={d.group} className="text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-foreground">{d.label}</span>
                    <span className="tabular-nums text-muted-foreground">{d.share}%</span>
                  </div>
                  <div className="mt-0.5 h-1.5 rounded bg-secondary">
                    <div className="h-1.5 rounded bg-primary" style={{ width: `${Math.max(4, d.share)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">Needs a few yes and no answers.</p>
          )}
        </div>
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Pulls them in</p>
          <EvidenceList items={b.likes} tone="pos" />
        </div>
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Turns them off</p>
          <EvidenceList items={b.dislikes} tone="neg" />
        </div>
      </div>

      {brand && (
        <p className="rounded-lg border border-border px-3 py-2 text-sm text-foreground">
          <span className="font-medium">Brand check:</span> yes to {brand.yes} of {brand.seen} {brand.brand}.{" "}
          {brand.isStandIn
            ? `That's mostly explained by ${brand.explainedBy.map((e) => chip(e)).join(", ")}, which they also like from other brands. The brand itself adds little.`
            : brand.explainedBy.length
              ? `Still a real pull after colors, shape and story are accounted for (they also like ${brand.explainedBy.map((e) => chip(e)).join(", ")}).`
              : "The brand itself is the pull."}
        </p>
      )}

      <div className="grid gap-4 text-sm sm:grid-cols-3">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Price</p>
          <p className="text-foreground">{SENSITIVITY[b.price.sensitivity]}</p>
          {b.price.band && (
            <p className="tabular-nums text-xs text-muted-foreground">
              Comfort zone {usd(b.price.band.low)}–{usd(b.price.band.high)}
            </p>
          )}
          {b.price.oddsAtPlus50 != null && (
            <p className="text-xs text-muted-foreground">
              +50% price → yes odds ×{b.price.oddsAtPlus50.toFixed(2)}
            </p>
          )}
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">New vs used</p>
          <p className="text-foreground">{CONDITION[b.condition]}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">How they swipe</p>
          {b.decisiveness ? (
            <>
              <p className="text-foreground">{b.decisiveness.label}</p>
              <p className="text-xs text-muted-foreground">
                Yes to {Math.round(b.decisiveness.yesRate * 100)}%
                {b.decisiveness.medianDwellMs != null ? ` · ${(b.decisiveness.medianDwellMs / 1000).toFixed(1)}s per card` : ""}
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">Fewer than 10 swipes</p>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Pitch these now (in stock, in their size)</p>
          {deep.pitchNow.length ? (
            <ul className="space-y-2 text-sm">
              {deep.pitchNow.map((p) => (
                <li key={p.productId} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/product/${p.slug}`} target="_blank" className="line-clamp-1 text-foreground hover:underline">
                      {p.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {p.size} · {p.grade} · <span className="tabular-nums">{usd(p.price)}</span>
                      {p.why.length ? ` · ${p.why.join(", ")}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-xs tabular-nums text-foreground">
                    {Math.round(p.match * 100)}% match
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">Nothing in stock in their sizes right now.</p>
          )}
        </div>
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Near misses (looked a while, price was the problem)</p>
          {deep.nearMisses.length ? (
            <ul className="space-y-1.5 text-sm">
              {deep.nearMisses.map((n) => (
                <li key={`${n.productId}-${n.shownPrice}`} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-foreground">{n.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    passed at {usd(n.shownPrice)} · likely yes ~{usd(n.offerAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">None yet.</p>
          )}
        </div>
      </div>
    </section>
  );
}
