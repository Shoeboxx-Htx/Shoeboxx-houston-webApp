"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ArrowRight, ChevronDown, Copy, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { ImageUploader } from "@/components/admin/image-uploader";
import { createProduct } from "@/lib/actions/admin-products";
import { LabelScanner } from "@/components/admin/label-scanner";
import type { LabelRead } from "@/lib/labels/read-label";
import type { ExistingStyle } from "@/lib/queries/admin";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CONDITION_GRADES,
  CONDITION_META,
  isUsedGrade,
  type Category,
  type ConditionGrade,
} from "@/lib/constants";
import { pairName } from "@/lib/product-name";

interface UnitDraft {
  key: string;
  size: string;
  condition_grade: ConditionGrade;
  asking_price: string;
  cost_basis: string;
  condition_notes: string;
  unit_photos: string[];
}

const field =
  "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:text-sm";
const labelCls = "mb-1 block text-xs font-medium text-foreground";
const chip = "rounded-full border px-3 py-1.5 text-sm transition-colors";
const chipOn = "border-primary bg-primary text-primary-foreground";
const chipOff = "border-border text-foreground hover:bg-secondary";

/** Quick-tap sizes. Anything else can be typed. */
const QUICK_SIZES: Record<Category, string[]> = {
  sneakers: ["7", "7.5", "8", "8.5", "9", "9.5", "10", "10.5", "11", "11.5", "12", "13"],
  apparel: ["XS", "S", "M", "L", "XL", "XXL"],
  accessories: ["OS"],
};

function newUnit(from?: Partial<UnitDraft>): UnitDraft {
  return {
    key: crypto.randomUUID(),
    size: from?.size ?? "",
    condition_grade: from?.condition_grade ?? "DS",
    asking_price: from?.asking_price ?? "",
    cost_basis: from?.cost_basis ?? "",
    condition_notes: from?.condition_notes ?? "",
    unit_photos: from?.unit_photos ? [...from.unit_photos] : [],
  };
}

function Step({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex items-baseline gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background">
          {n}
        </span>
        <div>
          <h2 className="font-display text-lg uppercase tracking-wide text-foreground">{title}</h2>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

/**
 * Add a product in four steps, phone first: photos, what it is (scan the box
 * label to fill it), the pairs (tap a size, a condition, type a price), then
 * go live. Afterwards the product page opens with "Post it" ready.
 */
export function AddProductForm({
  suggestions,
  seeCost = true,
}: {
  suggestions: { brands: string[]; models: string[]; styles: ExistingStyle[] };
  /** Show the private Cost field (view_financials). Server enforces too. */
  seeCost?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [heroImages, setHeroImages] = useState<string[]>([]);
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [colorway, setColorway] = useState("");
  const [category, setCategory] = useState<Category>("sneakers");
  const [styleCode, setStyleCode] = useState("");
  const [retailPrice, setRetailPrice] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [publishLive, setPublishLive] = useState(true);
  const [units, setUnits] = useState<UnitDraft[]>([newUnit()]);

  const updateUnit = (key: string, patch: Partial<UnitDraft>) =>
    setUnits((us) => us.map((u) => (u.key === key ? { ...u, ...patch } : u)));
  const removeUnit = (key: string) => setUnits((us) => (us.length > 1 ? us.filter((u) => u.key !== key) : us));
  const duplicateUnit = (key: string) =>
    setUnits((us) => {
      const src = us.find((u) => u.key === key);
      return src ? [...us, newUnit({ ...src, size: "", unit_photos: [] })] : us;
    });

  // Same style already in the catalog? Then add a pair to it instead.
  const matches = useMemo(() => {
    const code = styleCode.trim().toLowerCase();
    const b = brand.trim().toLowerCase();
    const m = model.trim().toLowerCase();
    if (!code && (b.length < 2 || m.length < 3)) return [];
    return suggestions.styles
      .filter((s) =>
        code
          ? (s.styleCode ?? "").toLowerCase() === code
          : s.brand.toLowerCase() === b &&
            s.model.toLowerCase().includes(m) &&
            (!colorway.trim() || (s.colorway ?? "").toLowerCase().includes(colorway.trim().toLowerCase())),
      )
      .slice(0, 3);
  }, [suggestions.styles, brand, model, colorway, styleCode]);

  // Box label photo -> fill what was read (staff review before saving).
  function applyLabel(r: LabelRead) {
    if (r.brand) setBrand(r.brand);
    if (r.model) setModel(r.model);
    if (r.colorway) setColorway(r.colorway);
    if (r.style_code) setStyleCode(r.style_code);
    if (r.retail_price != null) setRetailPrice(String(r.retail_price));
    if (r.category) setCategory(r.category);
    if (r.description && !description.trim()) setDescription(r.description);
    if (r.upc) setTags((t) => (t ? t : `upc:${r.upc}`));
    const size = r.size;
    if (size) setUnits((us) => us.map((u, i) => (i === 0 && !u.size ? { ...u, size } : u)));
  }

  function submit() {
    if (!brand.trim() || !model.trim()) {
      toast.error("Add the brand and model (or scan the box label).");
      return;
    }
    for (const u of units) {
      if (!u.size.trim() || !u.asking_price) {
        toast.error("Every pair needs a size and a price.");
        return;
      }
      if (isUsedGrade(u.condition_grade) && !u.condition_notes.trim()) {
        toast.error(`${u.condition_grade} pairs need a line about the condition.`);
        return;
      }
    }
    const live = publishLive && heroImages.length > 0;
    if (publishLive && !live) toast.message("No photos yet, so it's saved as a draft.");

    startTransition(async () => {
      const res = await createProduct({
        brand,
        model,
        colorway: colorway || undefined,
        category,
        style_code: styleCode || undefined,
        retail_price: retailPrice || undefined,
        description: description || undefined,
        tags: tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        hero_images: heroImages,
        status: live ? "live" : "draft",
        units: units.map((u) => ({
          size: u.size,
          condition_grade: u.condition_grade,
          asking_price: u.asking_price,
          cost_basis: u.cost_basis || undefined,
          condition_notes: u.condition_notes || undefined,
          unit_photos: u.unit_photos,
        })),
      });

      if (res.ok && res.productId) {
        toast.success(live ? "It's live." : "Saved as a draft.");
        router.push(`/admin/products/${res.productId}${live ? "?new=1" : ""}`);
      } else {
        toast.error(res.message ?? "Could not create product.");
      }
    });
  }

  return (
    <div className="space-y-10 pb-24 sm:pb-0">
      <Step n={1} title="Photos" hint="Shoot the pair. The first photo is the cover.">
        <ImageUploader value={heroImages} onChange={setHeroImages} folder="products" />
      </Step>

      <Step n={2} title="What is it" hint="Got the box? Scan the label and we fill this in.">
        <LabelScanner onRead={applyLabel} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Brand</label>
            <input list="brand-list" value={brand} onChange={(e) => setBrand(e.target.value)} className={field} placeholder="Jordan" />
            <datalist id="brand-list">
              {suggestions.brands.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </div>
          <div>
            <label className={labelCls}>Model</label>
            <input
              list="model-list"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className={field}
              placeholder="Air Jordan 1 Retro High OG"
            />
            <datalist id="model-list">
              {suggestions.models.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Colorway</label>
            <input value={colorway} onChange={(e) => setColorway(e.target.value)} className={field} placeholder="Chicago Lost & Found" />
          </div>
        </div>

        {matches.length > 0 && (
          <div className="space-y-2 rounded-xl border border-primary/40 bg-primary/5 p-3">
            <p className="text-sm font-medium text-foreground">Already in the catalog. Add a pair to it instead?</p>
            {matches.map((s) => (
              <Link
                key={s.id}
                href={`/admin/products/${s.id}`}
                className="flex items-center justify-between gap-2 rounded-lg bg-background px-3 py-2 text-sm hover:bg-secondary"
              >
                <span className="min-w-0 truncate">
                  {pairName(s)}
                  {s.colorway ? ` “${s.colorway}”` : ""}
                  {s.styleCode ? <span className="text-muted-foreground"> · {s.styleCode}</span> : null}
                </span>
                <ArrowRight className="size-4 shrink-0" />
              </Link>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button key={c} type="button" onClick={() => setCategory(c)} className={cn(chip, category === c ? chipOn : chipOff)}>
              {CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          aria-expanded={moreOpen}
        >
          <ChevronDown className={cn("size-4 transition-transform", moreOpen && "rotate-180")} />
          More details (style code, retail, description, tags)
        </button>
        {moreOpen && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Style code</label>
              <input value={styleCode} onChange={(e) => setStyleCode(e.target.value)} className={field} placeholder="DZ5485-612" />
            </div>
            <div>
              <label className={labelCls}>Retail price</label>
              <input
                type="number"
                inputMode="decimal"
                value={retailPrice}
                onChange={(e) => setRetailPrice(e.target.value)}
                className={cn(field, "tnum")}
                placeholder="180"
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Description</label>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={field} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Tags (comma-separated)</label>
              <input value={tags} onChange={(e) => setTags(e.target.value)} className={field} placeholder="jordan, aj1, chicago" />
            </div>
          </div>
        )}
      </Step>

      <Step n={3} title="Pairs" hint="One card per physical pair. Tap a size and condition, type the price.">
        {units.map((u, i) => (
          <UnitCard
            key={u.key}
            unit={u}
            index={i}
            category={category}
            canRemove={units.length > 1}
            seeCost={seeCost}
            onChange={(patch) => updateUnit(u.key, patch)}
            onDuplicate={() => duplicateUnit(u.key)}
            onRemove={() => removeUnit(u.key)}
          />
        ))}
        <button
          type="button"
          onClick={() => setUnits((us) => [...us, newUnit({ condition_grade: us[us.length - 1]?.condition_grade, asking_price: us[us.length - 1]?.asking_price })])}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border py-3 text-sm font-medium text-foreground hover:bg-secondary"
        >
          <Plus className="size-4" /> Another pair of this style
        </button>
      </Step>

      <Step n={4} title="Go live">
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
          <span>
            <span className="block text-sm font-medium text-foreground">Live on the site now</span>
            <span className="block text-xs text-muted-foreground">
              Off saves a draft only staff can see. Next you can post it to Instagram and TikTok.
            </span>
          </span>
          <Switch checked={publishLive} onCheckedChange={setPublishLive} />
        </label>
      </Step>

      {/* Phones: the button stays in reach above the tab bar. */}
      <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 border-t border-border bg-background/95 p-3 backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:p-0">
        <button
          type="button"
          onClick={submit}
          disabled={isPending}
          className="w-full rounded-xl bg-primary px-6 py-3.5 text-base font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60 sm:w-auto"
        >
          {isPending ? "Saving…" : publishLive ? `Put ${units.length === 1 ? "it" : `${units.length} pairs`} live` : "Save draft"}
        </button>
      </div>
    </div>
  );
}

function UnitCard({
  unit,
  index,
  category,
  canRemove,
  seeCost,
  onChange,
  onDuplicate,
  onRemove,
}: {
  unit: UnitDraft;
  index: number;
  category: Category;
  canRemove: boolean;
  seeCost: boolean;
  onChange: (patch: Partial<UnitDraft>) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const used = isUsedGrade(unit.condition_grade);
  const [photosOpen, setPhotosOpen] = useState(unit.unit_photos.length > 0);
  return (
    <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-foreground">Pair {index + 1}</span>
        <div className="flex gap-1">
          <button type="button" onClick={onDuplicate} title="Same again, different size" className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground">
            <Copy className="size-4" />
          </button>
          {canRemove && (
            <button type="button" onClick={onRemove} title="Remove" className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-red-500">
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
      </div>

      <div>
        <label className={labelCls}>Size</label>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {QUICK_SIZES[category].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onChange({ size: s })}
              className={cn(chip, "min-w-11 px-2.5 py-1 tnum", unit.size === s ? chipOn : chipOff)}
            >
              {s}
            </button>
          ))}
        </div>
        <input value={unit.size} onChange={(e) => onChange({ size: e.target.value })} className={field} placeholder="Or type it: W 8, GS 6, 32x30…" />
      </div>

      <div>
        <label className={labelCls}>Condition</label>
        <div className="flex flex-wrap gap-1.5">
          {CONDITION_GRADES.map((g) => (
            <button
              key={g}
              type="button"
              title={CONDITION_META[g].meaning}
              onClick={() => onChange({ condition_grade: g })}
              className={cn(chip, "py-1", unit.condition_grade === g ? chipOn : chipOff)}
            >
              {CONDITION_META[g].label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{CONDITION_META[unit.condition_grade].meaning}</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>Price</label>
          <input
            type="number"
            inputMode="decimal"
            value={unit.asking_price}
            onChange={(e) => onChange({ asking_price: e.target.value })}
            className={cn(field, "price text-lg")}
            placeholder="450"
          />
        </div>
        {seeCost && (
          <div>
            <label className={labelCls}>Cost (private)</label>
            <input
              type="number"
              inputMode="decimal"
              value={unit.cost_basis}
              onChange={(e) => onChange({ cost_basis: e.target.value })}
              className={cn(field, "tnum")}
              placeholder="300"
            />
          </div>
        )}
      </div>

      {used && (
        <div>
          <label className={labelCls}>
            Condition notes <span className="text-red-500">*</span>
          </label>
          <textarea
            value={unit.condition_notes}
            onChange={(e) => onChange({ condition_notes: e.target.value })}
            rows={2}
            className={field}
            placeholder="Worn twice. Faint heel crease, no separation. Box included."
          />
        </div>
      )}

      {used || photosOpen ? (
        <ImageUploader
          value={unit.unit_photos}
          onChange={(paths) => onChange({ unit_photos: paths })}
          folder="units"
          label="Photos of this exact pair"
          hint={used ? "Show any wear" : "Optional"}
        />
      ) : (
        <button type="button" onClick={() => setPhotosOpen(true)} className="text-sm text-muted-foreground hover:text-foreground">
          + Photos of this exact pair (optional)
        </button>
      )}
    </div>
  );
}
