"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Copy, Trash2, Plus } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ImageUploader } from "@/components/admin/image-uploader";
import { createProduct } from "@/lib/actions/admin-products";
import { LabelScanner } from "@/components/admin/pricing/label-scanner";
import { PriceAssist } from "@/components/admin/pricing/price-assist";
import type { LabelRead } from "@/lib/pricing/engine";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CONDITION_GRADES,
  CONDITION_META,
  isUsedGrade,
  type Category,
  type ConditionGrade,
} from "@/lib/constants";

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
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
const labelCls = "mb-1 block text-xs font-medium text-foreground";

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

export function AddProductForm({
  suggestions,
  seeCost = true,
}: {
  suggestions: { brands: string[]; models: string[] };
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
  const [publishLive, setPublishLive] = useState(false);
  const [units, setUnits] = useState<UnitDraft[]>([newUnit()]);

  const updateUnit = (key: string, patch: Partial<UnitDraft>) =>
    setUnits((us) => us.map((u) => (u.key === key ? { ...u, ...patch } : u)));
  const removeUnit = (key: string) =>
    setUnits((us) => (us.length > 1 ? us.filter((u) => u.key !== key) : us));
  const duplicateUnit = (key: string) =>
    setUnits((us) => {
      const src = us.find((u) => u.key === key);
      return src ? [...us, newUnit(src)] : us;
    });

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

  const draftFor = (u: UnitDraft) => () => ({
    brand,
    model,
    colorway: colorway || undefined,
    category,
    size: u.size || undefined,
    grade: u.condition_grade,
    retailPrice: retailPrice || undefined,
    costBasis: u.cost_basis || undefined,
  });

  function submit() {
    if (!brand.trim() || !model.trim()) {
      toast.error("Brand and model are required.");
      return;
    }
    for (const u of units) {
      if (!u.size.trim() || !u.asking_price) {
        toast.error("Every unit needs a size and price.");
        return;
      }
      if (isUsedGrade(u.condition_grade) && !u.condition_notes.trim()) {
        toast.error(`${u.condition_grade} units need condition notes.`);
        return;
      }
    }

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
        status: publishLive ? "live" : "draft",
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
        toast.success("Product created.");
        router.push(`/admin/products/${res.productId}`);
      } else {
        toast.error(res.message ?? "Could not create product.");
      }
    });
  }

  return (
    <div className="space-y-8">
      {/* Photos first */}
      <section>
        <ImageUploader
          value={heroImages}
          onChange={setHeroImages}
          folder="products"
          label="Photos"
          hint="First is the cover"
        />
      </section>

      {/* Details */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            New pair with a box? Scan the label to fill the details and draft the description.
          </p>
          <LabelScanner onRead={applyLabel} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Brand</label>
            <input
              list="brand-list"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className={field}
              placeholder="Jordan"
            />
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
          <div>
            <label className={labelCls}>Colorway</label>
            <input
              value={colorway}
              onChange={(e) => setColorway(e.target.value)}
              className={field}
              placeholder="Chicago Lost & Found"
            />
          </div>
          <div>
            <label className={labelCls}>Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as Category)}
              className={field}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Style code (optional)</label>
            <input
              value={styleCode}
              onChange={(e) => setStyleCode(e.target.value)}
              className={field}
              placeholder="DZ5485-612"
            />
          </div>
          <div>
            <label className={labelCls}>Retail price (optional)</label>
            <input
              type="number"
              value={retailPrice}
              onChange={(e) => setRetailPrice(e.target.value)}
              className={cn(field, "tabular-nums")}
              placeholder="180"
            />
          </div>
        </div>
        <div>
          <label className={labelCls}>Description (optional)</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            className={field}
          />
        </div>
        <div>
          <label className={labelCls}>Tags (comma-separated, optional)</label>
          <input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            className={field}
            placeholder="jordan, aj1, chicago"
          />
        </div>
      </section>

      {/* Units */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm uppercase tracking-widest text-foreground">
            Pairs / Units
          </h2>
          <button
            type="button"
            onClick={() => setUnits((us) => [...us, newUnit()])}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:border-ring"
          >
            <Plus className="size-3.5" /> Add unit
          </button>
        </div>

        {units.map((u, i) => (
          <UnitRow
            key={u.key}
            unit={u}
            index={i}
            canRemove={units.length > 1}
            seeCost={seeCost}
            getDraft={draftFor(u)}
            onChange={(patch) => updateUnit(u.key, patch)}
            onDuplicate={() => duplicateUnit(u.key)}
            onRemove={() => removeUnit(u.key)}
          />
        ))}
      </section>

      {/* Publish */}
      <section className="flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={publishLive}
            onChange={(e) => setPublishLive(e.target.checked)}
            className="size-4 accent-[var(--gold-deep)]"
          />
          Publish live now{" "}
          <span className="text-muted-foreground">(otherwise saved as draft)</span>
        </label>
        <button
          type="button"
          onClick={submit}
          disabled={isPending}
          className="rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          {isPending ? "Saving…" : "Create product"}
        </button>
      </section>
    </div>
  );
}

function UnitRow({
  unit,
  index,
  canRemove,
  seeCost,
  getDraft,
  onChange,
  onDuplicate,
  onRemove,
}: {
  unit: UnitDraft;
  index: number;
  canRemove: boolean;
  seeCost: boolean;
  getDraft: () => Record<string, unknown>;
  onChange: (patch: Partial<UnitDraft>) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const used = isUsedGrade(unit.condition_grade);
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">
          Unit {index + 1}
        </span>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onDuplicate}
            title="Duplicate"
            className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <Copy className="size-4" />
          </button>
          {canRemove && (
            <button
              type="button"
              onClick={onRemove}
              title="Remove"
              className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-red-500"
            >
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div>
          <label className={labelCls}>Size</label>
          <input
            value={unit.size}
            onChange={(e) => onChange({ size: e.target.value })}
            className={field}
            placeholder="M 10"
          />
        </div>
        <div>
          <label className={labelCls}>Condition</label>
          <select
            value={unit.condition_grade}
            onChange={(e) =>
              onChange({ condition_grade: e.target.value as ConditionGrade })
            }
            className={field}
          >
            {CONDITION_GRADES.map((g) => (
              <option key={g} value={g}>
                {CONDITION_META[g].label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>Price</label>
          <input
            type="number"
            value={unit.asking_price}
            onChange={(e) => onChange({ asking_price: e.target.value })}
            className={cn(field, "tabular-nums")}
            placeholder="450"
          />
        </div>
        {seeCost && (
          <div>
            <label className={labelCls}>Cost (private)</label>
            <input
              type="number"
              value={unit.cost_basis}
              onChange={(e) => onChange({ cost_basis: e.target.value })}
              className={cn(field, "tabular-nums")}
              placeholder="300"
            />
          </div>
        )}
      </div>

      {seeCost && (
        <PriceAssist
          className="mt-2"
          getDraft={getDraft}
          onUse={(price) => onChange({ asking_price: String(price) })}
        />
      )}

      {used && (
        <div className="mt-2">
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

      <div className="mt-3">
        <ImageUploader
          value={unit.unit_photos}
          onChange={(paths) => onChange({ unit_photos: paths })}
          folder="units"
          label="Photos of the actual pair"
          hint={used ? "Required for used" : "Optional"}
        />
      </div>
    </div>
  );
}
