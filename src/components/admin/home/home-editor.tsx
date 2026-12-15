"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ExternalLink, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { saveHomeLayoutAction, setStaffPickAction } from "@/lib/actions/admin-home";
import {
  HERO_DEFAULT_COPY,
  MAX_ROW_PRODUCTS,
  PERSONALIZE_INFO,
  PERSONALIZE_MODES,
  SECTION_INFO,
  isBuiltIn,
  newRowId,
  type HomeLayout,
  type HomeRow,
} from "@/lib/home-layout";
import { SITE_PAGES } from "@/lib/site-pages";

export interface PickerProduct {
  id: string;
  label: string;
  brand: string;
  category: string;
  image: string | null;
  price: number | null;
  featured: boolean;
  createdAt: string;
}

const field =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground sm:text-sm";
const card = "space-y-4 rounded-xl border border-border bg-card p-4";

export function HomeEditor({ initial, products }: { initial: HomeLayout; products: PickerProduct[] }) {
  const router = useRouter();
  const [layout, setLayout] = useState<HomeLayout>(initial);
  const [dirty, setDirty] = useState(false);
  const [saving, startSave] = useTransition();
  const [editing, setEditing] = useState<HomeRow | null>(null);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const update = (fn: (l: HomeLayout) => HomeLayout) => {
    setLayout((l) => fn(l));
    setDirty(true);
  };
  const setHero = (patch: Partial<HomeLayout["hero"]>) => update((l) => ({ ...l, hero: { ...l.hero, ...patch } }));

  const move = (i: number, d: -1 | 1) =>
    update((l) => {
      const s = [...l.sections];
      const j = i + d;
      if (j < 0 || j >= s.length) return l;
      [s[i], s[j]] = [s[j], s[i]];
      return { ...l, sections: s };
    });

  const saveRow = (row: HomeRow) => {
    update((l) => {
      const exists = l.rows.some((r) => r.id === row.id);
      return {
        ...l,
        rows: exists ? l.rows.map((r) => (r.id === row.id ? row : r)) : [...l.rows, row],
        sections: exists ? l.sections : [{ id: row.id, on: true }, ...l.sections],
      };
    });
    setEditing(null);
  };

  const removeRow = (id: string) =>
    update((l) => ({ ...l, rows: l.rows.filter((r) => r.id !== id), sections: l.sections.filter((s) => s.id !== id) }));

  const save = () =>
    startSave(async () => {
      const res = await saveHomeLayoutAction(layout);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setDirty(false);
      router.refresh();
    });

  const heroPair = layout.hero.productId ? byId.get(layout.hero.productId) : undefined;

  return (
    <div className="space-y-5">
      {/* ------------------------------------------------------------- Hero */}
      <section className={card}>
        <Heading title="Top of the page" hint="The big photo and headline shoppers see first." />
        <div className="grid gap-2 sm:grid-cols-3">
          {(
            [
              ["auto", "Automatic", "Newest staff pick or arrival with a photo."],
              ["product", "Choose a pair", "Feature one pair you pick."],
              ["logo", "Logo only", "Your logo instead of a photo."],
            ] as const
          ).map(([mode, label, hint]) => (
            <Choice key={mode} on={layout.hero.mode === mode} onClick={() => setHero({ mode })} label={label} hint={hint} />
          ))}
        </div>
        {layout.hero.mode === "product" && (
          <div className="space-y-2">
            {heroPair ? (
              <PairRow p={heroPair} action={<IconButton label="Change" onClick={() => setHero({ productId: null })} icon={X} />} />
            ) : (
              <ProductPicker products={products} onPick={(p) => setHero({ productId: p.id })} placeholder="Search for the pair to feature" />
            )}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Small line above" value={layout.hero.eyebrow} max={40} placeholder="Your city (from Settings)" onChange={(v) => setHero({ eyebrow: v })} />
          <TextField label="Headline" value={layout.hero.headline} max={40} placeholder={HERO_DEFAULT_COPY.headline} onChange={(v) => setHero({ headline: v })} />
        </div>
        <TextField label="Line under the headline" value={layout.hero.subhead} max={160} placeholder={HERO_DEFAULT_COPY.subhead} onChange={(v) => setHero({ subhead: v })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <ButtonField label="Main button" value={layout.hero.primary} onChange={(primary) => setHero({ primary })} />
          <ButtonField label="Second button" value={layout.hero.secondary} onChange={(secondary) => setHero({ secondary })} />
        </div>
      </section>

      {/* --------------------------------------------------------- Sections */}
      <section className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <Heading title="Rows on the page" hint="Turn rows on or off and use the arrows to set the order." />
          <button
            type="button"
            onClick={() => setEditing({ id: newRowId(), title: "", source: "picked", productIds: [], filter: "" })}
            disabled={layout.rows.length >= 6}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            <Plus className="size-4" /> Add a row
          </button>
        </div>

        {editing && (
          <RowEditor key={editing.id} row={editing} products={products} byId={byId} onCancel={() => setEditing(null)} onSave={saveRow} />
        )}

        <ol className="divide-y divide-border rounded-lg border border-border">
          {layout.sections.map((s, i) => {
            const row = layout.rows.find((r) => r.id === s.id);
            const info = isBuiltIn(s.id) ? SECTION_INFO[s.id] : null;
            if (!info && !row) return null;
            const personalOff = s.id === "your_size" && layout.personalize === "off";
            return (
              <li key={s.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="flex flex-col">
                  <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="text-muted-foreground hover:text-foreground disabled:opacity-30">
                    <ArrowUp className="size-4" />
                  </button>
                  <button type="button" aria-label="Move down" disabled={i === layout.sections.length - 1} onClick={() => move(i, 1)} className="text-muted-foreground hover:text-foreground disabled:opacity-30">
                    <ArrowDown className="size-4" />
                  </button>
                </div>
                <div className={cn("min-w-0 flex-1", !s.on && "opacity-50")}>
                  <p className="truncate text-sm font-medium text-foreground">
                    {info?.label ?? row?.title}
                    {row && <span className="ml-2 rounded bg-secondary px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">Your row</span>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {personalOff
                      ? "Off because personal rows are off (below)."
                      : (info?.hint ??
                        (row?.source === "picked" ? `${row.productIds.length} hand-picked pairs` : `Pairs matching ${row?.filter || "everything"}`))}
                  </p>
                </div>
                {row && (
                  <>
                    <IconButton label="Edit row" icon={Pencil} onClick={() => setEditing(row)} />
                    <IconButton label="Delete row" icon={Trash2} onClick={() => removeRow(row.id)} />
                  </>
                )}
                <Switch
                  checked={s.on}
                  aria-label={`Show ${info?.label ?? row?.title}`}
                  onCheckedChange={(on: boolean) =>
                    update((l) => ({ ...l, sections: l.sections.map((x) => (x.id === s.id ? { ...x, on } : x)) }))
                  }
                />
              </li>
            );
          })}
        </ol>
      </section>

      {/* ------------------------------------------------------ Staff picks */}
      <StaffPicks products={products} />

      {/* --------------------------------------------------- Personalization */}
      <section className={card}>
        <Heading
          title="Personal touches"
          hint="Prices and what's for sale are the same for everyone. This only adds a row for shoppers we know. Shoppers can turn it off in their account."
        />
        <div className="grid gap-2">
          {PERSONALIZE_MODES.map((m) => (
            <Choice
              key={m}
              on={layout.personalize === m}
              onClick={() => update((l) => ({ ...l, personalize: m }))}
              label={PERSONALIZE_INFO[m].label}
              hint={PERSONALIZE_INFO[m].hint}
            />
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------- Save */}
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-3 rounded-xl border border-border bg-card/95 p-3 backdrop-blur lg:bottom-4">
        <Link href="/" target="_blank" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          View home page <ExternalLink className="size-3.5" />
        </Link>
        <button
          type="button"
          onClick={save}
          disabled={saving || !dirty}
          className="rounded-md bg-primary px-5 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {saving ? "Saving…" : dirty ? "Save" : "Saved"}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Heading({ title, hint }: { title: string; hint: string }) {
  return (
    <div>
      <h2 className="font-display text-lg uppercase tracking-wide text-foreground">{title}</h2>
      <p className="text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}

function Choice({ on, onClick, label, hint }: { on: boolean; onClick: () => void; label: string; hint: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn("rounded-lg border px-3 py-2 text-left text-sm", on ? "border-primary bg-primary/10" : "border-border")}
    >
      <span className="block font-medium text-foreground">{label}</span>
      <span className="block text-xs text-muted-foreground">{hint}</span>
    </button>
  );
}

function TextField({
  label,
  value,
  max,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  max: number;
  placeholder?: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-foreground">{label}</span>
      <input className={field} value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function ButtonField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: { label: string; href: string };
  onChange: (v: { label: string; href: string }) => void;
}) {
  const preset = SITE_PAGES.find((p) => p.path === value.href);
  return (
    <fieldset className="space-y-1.5 text-sm">
      <legend className="mb-1 text-foreground">{label}</legend>
      <input
        className={field}
        value={value.label}
        maxLength={30}
        placeholder="Button text (empty hides it)"
        onChange={(e) => onChange({ ...value, label: e.target.value })}
      />
      <select
        className={field}
        value={preset ? preset.path : "custom"}
        onChange={(e) => e.target.value !== "custom" && onChange({ ...value, href: e.target.value })}
        aria-label={`${label} goes to`}
      >
        {SITE_PAGES.map((p) => (
          <option key={p.path} value={p.path}>
            Goes to: {p.label}
          </option>
        ))}
        <option value="custom">Goes to: another page…</option>
      </select>
      {!preset && (
        <input className={field} value={value.href} maxLength={300} placeholder="/shop?brand=Nike" onChange={(e) => onChange({ ...value, href: e.target.value })} />
      )}
    </fieldset>
  );
}

function IconButton({ label, icon: Icon, onClick }: { label: string; icon: typeof X; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground">
      <Icon className="size-4" />
    </button>
  );
}

function Thumb({ src }: { src: string | null }) {
  return (
    <span className="relative size-10 shrink-0 overflow-hidden rounded bg-secondary">
      {src && <Image src={src} alt="" fill sizes="40px" className="object-cover" />}
    </span>
  );
}

function PairRow({ p, action }: { p: PickerProduct; action?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border px-2 py-1.5">
      <Thumb src={p.image} />
      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate text-foreground">{p.label}</p>
        <p className="text-xs text-muted-foreground tnum">
          {p.category}
          {p.price != null ? ` · from $${Math.round(p.price)}` : ""}
        </p>
      </div>
      {action}
    </div>
  );
}

function ProductPicker({
  products,
  onPick,
  exclude = [],
  placeholder = "Search in-stock pairs",
}: {
  products: PickerProduct[];
  onPick: (p: PickerProduct) => void;
  exclude?: string[];
  placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return products
      .filter((p) => !exclude.includes(p.id) && words.every((w) => p.label.toLowerCase().includes(w)))
      .slice(0, 20);
  }, [products, q, exclude]);
  return (
    <div>
      <input className={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      <ul className="mt-2 max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border">
        {list.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">No in-stock pairs match.</li>}
        {list.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-3 px-2 py-1.5 text-left text-sm hover:bg-secondary">
              <Thumb src={p.image} />
              <span className="min-w-0 flex-1 truncate text-foreground">{p.label}</span>
              <Plus className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Add or edit one of the shop's own rows. */
function RowEditor({
  row,
  products,
  byId,
  onCancel,
  onSave,
}: {
  row: HomeRow;
  products: PickerProduct[];
  byId: Map<string, PickerProduct>;
  onCancel: () => void;
  onSave: (r: HomeRow) => void;
}) {
  const [r, setR] = useState<HomeRow>(row);
  const [link, setLink] = useState(r.filter ? `/shop${r.filter}` : "");
  const brands = useMemo(() => [...new Set(products.map((p) => p.brand))].sort(), [products]);

  const moveId = (i: number, d: -1 | 1) =>
    setR((x) => {
      const ids = [...x.productIds];
      const j = i + d;
      if (j < 0 || j >= ids.length) return x;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      return { ...x, productIds: ids };
    });

  /** Accepts a pasted shop address ("https://…/shop?brand=Nike") or "/shop?…". */
  const setFromLink = (v: string) => {
    setLink(v);
    const at = v.indexOf("?");
    setR((x) => ({ ...x, filter: at >= 0 ? v.slice(at).replace(/#.*$/, "") : "" }));
  };

  const valid = r.title.trim() && (r.source === "filter" || r.productIds.length > 0);

  return (
    <div className="space-y-3 rounded-lg border-2 border-primary/60 bg-background p-3">
      <TextField label="Row title" value={r.title} max={40} placeholder="e.g. Holiday heat, Under $200, Jordan 1s" onChange={(title) => setR({ ...r, title })} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Choice on={r.source === "picked"} onClick={() => setR({ ...r, source: "picked" })} label="Pick the pairs" hint={`Up to ${MAX_ROW_PRODUCTS}, in your order. Sold pairs drop off on their own.`} />
        <Choice on={r.source === "filter"} onClick={() => setR({ ...r, source: "filter" })} label="Use a filter" hint="Fills itself: e.g. every Nike, or everything under $150." />
      </div>

      {r.source === "picked" ? (
        <div className="space-y-2">
          {r.productIds.map((id, i) => {
            const p = byId.get(id);
            return (
              <div key={id} className="flex items-center gap-2">
                <div className="flex flex-col">
                  <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => moveId(i, -1)} className="text-muted-foreground disabled:opacity-30">
                    <ArrowUp className="size-3.5" />
                  </button>
                  <button type="button" aria-label="Move down" disabled={i === r.productIds.length - 1} onClick={() => moveId(i, 1)} className="text-muted-foreground disabled:opacity-30">
                    <ArrowDown className="size-3.5" />
                  </button>
                </div>
                <div className="min-w-0 flex-1">
                  {p ? (
                    <PairRow p={p} />
                  ) : (
                    <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">Sold out (hidden on the site)</p>
                  )}
                </div>
                <IconButton label="Remove" icon={X} onClick={() => setR({ ...r, productIds: r.productIds.filter((x) => x !== id) })} />
              </div>
            );
          })}
          {r.productIds.length < MAX_ROW_PRODUCTS && (
            <ProductPicker products={products} exclude={r.productIds} onPick={(p) => setR({ ...r, productIds: [...r.productIds, p.id] })} />
          )}
        </div>
      ) : (
        <div className="space-y-2 text-sm">
          <div className="flex flex-wrap gap-2">
            <select
              className={cn(field, "w-auto")}
              value=""
              onChange={(e) => e.target.value && setFromLink(`/shop?brand=${encodeURIComponent(e.target.value)}`)}
              aria-label="Quick filter by brand"
            >
              <option value="">Quick pick: a brand…</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            {[
              ["Brand new", "/shop?condition=ds"],
              ["Under $150", "/shop?max=150"],
              ["Sneakers", "/shop?category=sneakers"],
              ["Below retail", "/shop?deal=below-retail"],
            ].map(([label, href]) => (
              <button key={href} type="button" onClick={() => setFromLink(href)} className="chip">
                {label}
              </button>
            ))}
          </div>
          <label className="block">
            <span className="mb-1 block text-foreground">Or paste a shop link</span>
            <input className={field} value={link} placeholder="Filter the shop how you like, copy the address, paste it here" onChange={(e) => setFromLink(e.target.value)} />
          </label>
          <p className="text-xs text-muted-foreground">Shows: {r.filter ? `/shop${r.filter}` : "everything, newest first"}</p>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-md px-3 py-2 text-sm text-muted-foreground">
          Cancel
        </button>
        <button
          type="button"
          disabled={!valid}
          onClick={() => onSave({ ...r, title: r.title.trim() })}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          Done
        </button>
      </div>
    </div>
  );
}

/** Staff picks are a star on the product, so they save right away. */
function StaffPicks({ products }: { products: PickerProduct[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState(false);
  const picks = products.filter((p) => p.featured);

  const set = (id: string, featured: boolean) =>
    start(async () => {
      const res = await setStaffPickAction({ id, featured });
      if (!res.ok) toast.error(res.message);
      else {
        toast.success(res.message);
        router.refresh();
      }
    });

  return (
    <section className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Heading title="Staff picks" hint="Starred pairs, newest first. Saves right away." />
        <button type="button" onClick={() => setAdding((a) => !a)} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm text-foreground">
          <Star className="size-4" /> {adding ? "Done" : "Add a pick"}
        </button>
      </div>
      {adding && <ProductPicker products={products} exclude={picks.map((p) => p.id)} onPick={(p) => set(p.id, true)} />}
      {picks.length === 0 ? (
        <p className="text-sm text-muted-foreground">No staff picks yet. The row stays hidden until you add one.</p>
      ) : (
        <div className={cn("space-y-2", pending && "opacity-60")}>
          {picks.map((p) => (
            <PairRow key={p.id} p={p} action={<IconButton label="Remove from staff picks" icon={X} onClick={() => set(p.id, false)} />} />
          ))}
        </div>
      )}
    </section>
  );
}
