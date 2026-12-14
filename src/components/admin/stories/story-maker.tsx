"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { archiveStoryPostAction, createStoryPostAction } from "@/lib/actions/admin-stories";

export interface StoryPick {
  id: string;
  label: string;
  units: { id: string; size: string; price: number }[];
}

export interface StoryListItem {
  id: string;
  code: string;
  shortUrl: string;
  template: "single" | "multi" | "price_drop";
  headline: string | null;
  createdAt: string;
  targetPath: string;
  pairs: string[];
  clicks: number;
  visitors: number;
  orders: number;
  revenue: number | null;
}

const TEMPLATES = [
  { value: "single", label: "One pair", hint: "Big photo, sizes in stock, price." },
  { value: "multi", label: "Drop (2-6 styles)", hint: "A grid of new arrivals." },
  { value: "price_drop", label: "Price drop", hint: "Old price struck through, new price." },
] as const;
type Template = (typeof TEMPLATES)[number]["value"];

const input =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground";

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Link copied.");
  } catch {
    toast.error("Couldn't copy. Long-press the link instead.");
  }
}

/** Build a story: template, pairs, optional headline -> image + short link. */
export function StoryMaker({ picks }: { picks: StoryPick[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [template, setTemplate] = useState<Template>("single");
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [unitId, setUnitId] = useState<string>("");
  const [headline, setHeadline] = useState("");
  const [targetPath, setTargetPath] = useState("");
  const [made, setMade] = useState<{ id: string; code: string } | null>(null);

  const multi = template === "multi";
  const max = multi ? 6 : 1;
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q ? picks.filter((p) => p.label.toLowerCase().includes(q)) : picks).slice(0, 30);
  }, [picks, query]);
  const firstPick = picks.find((p) => p.id === chosen[0]);

  function toggle(id: string) {
    setMade(null);
    setUnitId("");
    setChosen((cur) => {
      if (cur.includes(id)) return cur.filter((c) => c !== id);
      if (max === 1) return [id];
      return cur.length >= max ? cur : [...cur, id];
    });
  }

  function submit() {
    start(async () => {
      const res = await createStoryPostAction({
        template,
        productIds: chosen,
        unitId: !multi && unitId ? unitId : null,
        headline,
        targetPath,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setMade({ id: res.id, code: res.code });
      toast.success("Story ready.");
      router.refresh();
    });
  }

  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <section className="grid gap-5 rounded-xl border border-border bg-card p-4 md:grid-cols-[1fr_280px]">
      <div className="space-y-4">
        <div>
          <p className="mb-2 text-sm font-medium text-foreground">Template</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {TEMPLATES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => {
                  setTemplate(t.value);
                  setMade(null);
                  setUnitId("");
                  if (t.value !== "multi") setChosen((c) => c.slice(0, 1));
                }}
                className={`rounded-lg border px-3 py-2 text-left text-sm ${
                  template === t.value ? "border-primary bg-primary/10" : "border-border"
                }`}
              >
                <span className="block font-medium text-foreground">{t.label}</span>
                <span className="block text-xs text-muted-foreground">{t.hint}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-foreground">
            {multi ? `Styles (${chosen.length}/6)` : "Pair"}
          </p>
          <input
            className={input}
            placeholder="Search in-stock styles"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ul className="mt-2 max-h-56 divide-y divide-border overflow-y-auto rounded-md border border-border">
            {matches.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">No in-stock styles match.</li>}
            {matches.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => toggle(p.id)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm ${
                    chosen.includes(p.id) ? "bg-primary/10 text-foreground" : "text-foreground"
                  }`}
                >
                  <span className="min-w-0 truncate">{p.label}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {p.units.length} in stock{chosen.includes(p.id) ? " · ✓" : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        {!multi && firstPick && (
          <div>
            <p className="mb-2 text-sm font-medium text-foreground">
              {template === "price_drop" ? "Which pair dropped?" : "Feature one size (optional)"}
            </p>
            <select className={input} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              <option value="">{template === "price_drop" ? "Pick a size" : "All sizes in stock"}</option>
              {firstPick.units.map((u) => (
                <option key={u.id} value={u.id}>
                  Size {u.size} · ${Math.round(u.price)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block text-foreground">Headline (optional)</span>
            <input
              className={input}
              maxLength={80}
              placeholder={multi ? "Just landed" : template === "price_drop" ? "Price drop" : "In store now"}
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-foreground">Link goes to (optional)</span>
            <input
              className={input}
              placeholder={multi ? "/shop" : "the product page"}
              value={targetPath}
              onChange={(e) => setTargetPath(e.target.value)}
            />
          </label>
        </div>

        <button
          type="button"
          disabled={pending || chosen.length === 0}
          onClick={submit}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
        >
          {pending ? "Making…" : "Make story"}
        </button>
      </div>

      <div className="space-y-3">
        {made ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- generated PNG, not a static asset */}
            <img
              src={`/api/story/${made.id}`}
              alt="Story preview"
              className="aspect-[9/16] w-full rounded-lg border border-border object-cover"
            />
            <div className="flex flex-wrap gap-2">
              <a
                href={`/api/story/${made.id}?download=1`}
                className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
              >
                Download image
              </a>
              <button
                type="button"
                onClick={() => copy(`${origin}/s/${made.code}`)}
                className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground"
              >
                Copy link
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              In Instagram: add the image to your story, then a Link sticker with {origin.replace(/^https?:\/\//, "")}/s/
              {made.code}.
            </p>
          </>
        ) : (
          <div className="flex aspect-[9/16] w-full items-center justify-center rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Your story image shows here.
          </div>
        )}
      </div>
    </section>
  );
}

/** Past posts with taps, unique visitors, orders and (for financials) sales. */
export function StoryList({ items, showRevenue }: { items: StoryListItem[]; showRevenue: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">No story posts yet.</p>;
  }
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h2 className="mb-2 text-sm font-medium text-foreground">Posts</h2>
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
                {p.headline || TEMPLATES.find((t) => t.value === p.template)?.label} · {p.pairs.join(", ")}
              </p>
              <p className="text-xs text-muted-foreground">
                {new Date(p.createdAt).toLocaleDateString()} · goes to {p.targetPath}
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
                className="rounded-md border border-border px-2.5 py-1 text-xs text-foreground"
              >
                {p.shortUrl}
              </button>
              <a
                href={`/api/story/${p.id}?download=1`}
                className="rounded-md border border-border px-2.5 py-1 text-xs text-foreground"
              >
                Image
              </a>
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
          </li>
        ))}
      </ul>
    </section>
  );
}
