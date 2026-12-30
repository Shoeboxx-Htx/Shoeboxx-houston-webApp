"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Copy, FileText, Layers, Link2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { archiveStoryPostAction, createStoryPostAction } from "@/lib/actions/admin-stories";
import { ShareKit } from "@/components/admin/stories/share-kit";
import { SITE_PAGES } from "@/lib/site-pages";
import { useShopTime } from "@/components/shop-provider";

export interface StoryPick {
  id: string;
  label: string;
  brand: string;
  units: { id: string; size: string; price: number }[];
}

export interface StoryListItem {
  id: string;
  code: string;
  shortUrl: string;
  template: "single" | "multi" | "price_drop" | "link";
  headline: string | null;
  createdAt: string;
  targetPath: string;
  pairs: string[];
  clicks: number;
  visitors: number;
  orders: number;
  revenue: number | null;
}

const TEMPLATE_LABEL: Record<StoryListItem["template"], string> = {
  single: "One pair",
  multi: "Drop",
  price_drop: "Price drop",
  link: "Link",
};

/** What the link opens. Each maps to a post template. */
const KINDS = [
  { value: "pair", label: "A pair", hint: "Opens one pair's page.", icon: Sparkles },
  { value: "page", label: "A page", hint: "The shop, a brand, deals, sell to us…", icon: FileText },
  { value: "drop", label: "A few pairs", hint: "2-6 new arrivals together.", icon: Layers },
] as const;
type Kind = (typeof KINDS)[number]["value"];

const input =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground sm:text-sm";

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Link copied.");
  } catch {
    toast.error("Couldn't copy. Long-press the link instead.");
  }
}

/**
 * "Get a link": pick what it opens (a pair, a page or a few pairs), tap Get
 * link, copy. A ready picture, video and caption come with it for anyone who
 * wants them. Every link counts taps and sales for 7 days.
 */
export function StoryMaker({ picks }: { picks: StoryPick[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<Kind>("pair");
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [unitId, setUnitId] = useState<string>("");
  const [priceDrop, setPriceDrop] = useState(false);
  const [page, setPage] = useState<{ label: string; path: string } | null>(null);
  const [customPath, setCustomPath] = useState("");
  const [headline, setHeadline] = useState("");
  const [targetPath, setTargetPath] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [made, setMade] = useState<{ id: string; code: string } | null>(null);

  const multi = kind === "drop";
  const max = multi ? 6 : 1;
  const brands = useMemo(() => [...new Set(picks.map((p) => p.brand))].sort().slice(0, 24), [picks]);
  const matches = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return picks.filter((p) => words.every((w) => p.label.toLowerCase().includes(w))).slice(0, 30);
  }, [picks, query]);
  const firstPick = picks.find((p) => p.id === chosen[0]);

  const reset = () => {
    setMade(null);
    setUnitId("");
  };

  function toggle(id: string) {
    reset();
    setChosen((cur) => {
      if (cur.includes(id)) return cur.filter((c) => c !== id);
      if (max === 1) return [id];
      return cur.length >= max ? cur : [...cur, id];
    });
  }

  const pagePath = customPath.trim() || page?.path || "";
  const ready =
    kind === "page" ? !!pagePath : kind === "drop" ? chosen.length >= 2 : chosen.length === 1 && (!priceDrop || !!unitId);

  function submit() {
    start(async () => {
      const res = await createStoryPostAction(
        kind === "page"
          ? { template: "link", productIds: [], targetPath: pagePath, headline: headline || page?.label || "" }
          : {
              template: kind === "drop" ? "multi" : priceDrop ? "price_drop" : "single",
              productIds: chosen,
              unitId: kind === "pair" && unitId ? unitId : null,
              headline,
              targetPath,
            },
      );
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setMade({ id: res.id, code: res.code });
      router.refresh();
    });
  }

  return (
    <section className="grid gap-5 rounded-xl border border-border bg-card p-4 grid-cols-[minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-5">
        <div>
          <p className="mb-2 text-sm font-medium text-foreground">1. What should the link open?</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {KINDS.map((k) => (
              <button
                key={k.value}
                type="button"
                aria-pressed={kind === k.value}
                onClick={() => {
                  setKind(k.value);
                  reset();
                  if (k.value !== "drop") setChosen((c) => c.slice(0, 1));
                }}
                className={cn(
                  "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-left text-sm",
                  kind === k.value ? "border-primary bg-primary/10" : "border-border",
                )}
              >
                <k.icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span>
                  <span className="block font-medium text-foreground">{k.label}</span>
                  <span className="block text-xs text-muted-foreground">{k.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {kind === "page" ? (
          <div className="space-y-3">
            <p className="text-sm font-medium text-foreground">2. Pick the page</p>
            <div className="flex flex-wrap gap-2">
              {SITE_PAGES.map((p) => (
                <button
                  key={p.path}
                  type="button"
                  data-on={page?.path === p.path && !customPath}
                  onClick={() => {
                    setPage(p);
                    setCustomPath("");
                    reset();
                  }}
                  className="chip"
                >
                  {p.label}
                </button>
              ))}
            </div>
            {brands.length > 1 && (
              <div>
                <p className="mb-1.5 text-xs text-muted-foreground">Or one brand</p>
                <div className="flex flex-wrap gap-2">
                  {brands.map((b) => {
                    const path = `/shop?brand=${encodeURIComponent(b)}`;
                    return (
                      <button
                        key={b}
                        type="button"
                        data-on={page?.path === path && !customPath}
                        onClick={() => {
                          setPage({ label: b, path });
                          setCustomPath("");
                          reset();
                        }}
                        className="chip"
                      >
                        {b}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-muted-foreground">
                Or any page: open it on the site, copy the address, paste it here
              </span>
              <input
                className={input}
                placeholder="/shop?brand=Nike&size=10"
                value={customPath}
                onChange={(e) => {
                  setCustomPath(e.target.value);
                  reset();
                }}
              />
            </label>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-medium text-foreground">
              2. {multi ? `Pick 2-6 pairs (${chosen.length}/6)` : "Pick the pair"}
            </p>
            <input
              className={input}
              placeholder="Search in-stock pairs"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-md border border-border">
              {matches.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">No in-stock pairs match.</li>}
              {matches.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => toggle(p.id)}
                    aria-pressed={chosen.includes(p.id)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm text-foreground",
                      chosen.includes(p.id) && "bg-primary/10",
                    )}
                  >
                    <span className="min-w-0 truncate">{p.label}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {p.units.length} in stock{chosen.includes(p.id) ? " · ✓" : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {kind === "pair" && firstPick && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="mb-1 block text-foreground">Picture says</span>
                  <select
                    className={input}
                    value={priceDrop ? "drop" : "new"}
                    onChange={(e) => {
                      setPriceDrop(e.target.value === "drop");
                      reset();
                    }}
                  >
                    <option value="new">Just in</option>
                    <option value="drop">Price drop (old price crossed out)</option>
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-foreground">{priceDrop ? "Which size dropped?" : "One size (optional)"}</span>
                  <select className={input} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                    <option value="">{priceDrop ? "Pick a size" : "All sizes in stock"}</option>
                    {firstPick.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        Size {u.size} · ${Math.round(u.price)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>
        )}

        <div>
          <button
            type="button"
            onClick={() => setMoreOpen((o) => !o)}
            aria-expanded={moreOpen}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronDown className={cn("size-4 transition-transform", moreOpen && "rotate-180")} />
            Words on the picture{kind !== "page" ? " and where the link goes" : ""} (optional)
          </button>
          {moreOpen && (
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block text-foreground">Headline</span>
                <input
                  className={input}
                  maxLength={80}
                  placeholder={kind === "page" ? page?.label || "Shop now" : multi ? "Just landed" : priceDrop ? "Price drop" : "Just in"}
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                />
              </label>
              {kind !== "page" && (
                <label className="block text-sm">
                  <span className="mb-1 block text-foreground">Link opens</span>
                  <input
                    className={input}
                    placeholder={multi ? "/shop" : "the pair's page"}
                    value={targetPath}
                    onChange={(e) => setTargetPath(e.target.value)}
                  />
                </label>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={pending || !ready}
          onClick={submit}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-3 text-base font-semibold text-primary-foreground disabled:opacity-50 sm:w-auto"
        >
          <Link2 className="size-4" />
          {pending ? "Making your link…" : "Get link"}
        </button>
      </div>

      <div className="space-y-3">
        {made ? (
          <ShareKit key={made.id} postId={made.id} />
        ) : (
          <div className="flex min-h-[280px] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            <Link2 className="size-6" />
            <p>Your link shows up here, with a Copy button.</p>
            <p className="text-xs">For pairs you also get a story picture, a feed picture, a video and a caption.</p>
          </div>
        )}
      </div>
    </section>
  );
}

/** Past posts with taps, unique visitors, orders and (for financials) sales. */
export function StoryList({ items, showRevenue }: { items: StoryListItem[]; showRevenue: boolean }) {
  const at = useShopTime();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [openId, setOpenId] = useState<string | null>(null);
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">No links yet. Make your first one above.</p>;
  }
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h2 className="mb-2 text-sm font-medium text-foreground">Your links</h2>
      <ul className="divide-y divide-border">
        {items.map((p) => (
          <li key={p.id} className="flex flex-wrap items-start gap-3 py-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- generated PNG thumbnail */}
            <img
              src={`/api/story/${p.id}`}
              alt=""
              loading="lazy"
              className="aspect-[9/16] w-16 shrink-0 rounded border border-border object-cover"
            />
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate text-foreground">
                {p.headline || TEMPLATE_LABEL[p.template]}{p.pairs.length ? ` · ${p.pairs.join(", ")}` : ""}
              </p>
              <p className="text-xs text-muted-foreground">
                {at(p.createdAt)} · goes to {p.targetPath}
              </p>
              <p className="mt-1 text-xs text-foreground tnum">
                {p.clicks} taps · {p.visitors} people · {p.orders} {p.orders === 1 ? "sale" : "sales"}
                {showRevenue && p.revenue != null ? ` · $${Math.round(p.revenue).toLocaleString()}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={() => copy(`${window.location.origin}/s/${p.code}`)}
                title="Copy link"
                className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-foreground"
              >
                <Copy className="size-3" /> {p.shortUrl}
              </button>
              <button
                type="button"
                onClick={() => setOpenId((o) => (o === p.id ? null : p.id))}
                className="rounded-md border border-border px-2.5 py-1 text-xs text-foreground"
              >
                {openId === p.id ? "Close" : "Pictures & caption"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const res = await archiveStoryPostAction({ id: p.id, archived: true });
                    if (!res.ok) toast.error(res.message ?? "Couldn't save.");
                    else router.refresh();
                  })
                }
                className="rounded-md px-2.5 py-1 text-xs text-muted-foreground"
              >
                Hide
              </button>
            </div>
            {openId === p.id && (
              <div className="w-full pt-2">
                <ShareKit postId={p.id} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
