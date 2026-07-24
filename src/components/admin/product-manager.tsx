"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowLeft, ExternalLink, Plus, Trash2, Tag } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ImageUploader } from "@/components/admin/image-uploader";
import { ConditionBadge } from "@/components/product/condition-badge";
import { MarkSoldDialog } from "@/components/admin/mark-sold-dialog";
import { updateProduct } from "@/lib/actions/admin-products";
import { addUnit, updateUnit, removeUnit } from "@/lib/actions/admin-units";
import type { AdminUnit } from "@/lib/queries/admin";
import type { Database } from "@/lib/types/database";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CONDITION_GRADES,
  CONDITION_META,
  isUsedGrade,
  type Category,
  type ConditionGrade,
} from "@/lib/constants";

type Product = Database["public"]["Tables"]["products"]["Row"];

const field =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
const labelCls = "mb-1 block text-xs font-medium text-foreground";

export function ProductManager({
  product,
  units,
}: {
  product: Product;
  units: AdminUnit[];
}) {
  const router = useRouter();
  const available = units.filter((u) => u.status === "available");
  const sold = units.filter((u) => u.status === "sold");
  const other = units.filter((u) => !["available", "sold"].includes(u.status));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Catalog
        </Link>
        {product.status === "live" && (
          <Link
            href={`/product/${product.slug}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-gold"
          >
            View on site <ExternalLink className="size-3.5" />
          </Link>
        )}
      </div>

      <ProductDetails product={product} />

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm uppercase tracking-widest text-foreground">
            Units{" "}
            <span className="text-muted-foreground">
              ({available.length} available · {sold.length} sold)
            </span>
          </h2>
          <AddUnitButton productId={product.id} onDone={() => router.refresh()} />
        </div>

        {available.map((u) => (
          <UnitCard key={u.id} unit={u} onDone={() => router.refresh()} />
        ))}
        {sold.map((u) => (
          <UnitCard key={u.id} unit={u} onDone={() => router.refresh()} />
        ))}
        {other.map((u) => (
          <UnitCard key={u.id} unit={u} onDone={() => router.refresh()} />
        ))}
      </section>
    </div>
  );
}

function ProductDetails({ product }: { product: Product }) {
  const [isPending, startTransition] = useTransition();
  const [brand, setBrand] = useState(product.brand);
  const [model, setModel] = useState(product.model);
  const [colorway, setColorway] = useState(product.colorway ?? "");
  const [category, setCategory] = useState<Category>(product.category);
  const [styleCode, setStyleCode] = useState(product.style_code ?? "");
  const [retailPrice, setRetailPrice] = useState(
    product.retail_price != null ? String(product.retail_price) : "",
  );
  const [description, setDescription] = useState(product.description ?? "");
  const [tags, setTags] = useState((product.tags ?? []).join(", "));
  const [heroImages, setHeroImages] = useState<string[]>(product.hero_images ?? []);

  const save = () =>
    startTransition(async () => {
      const res = await updateProduct(product.id, {
        brand,
        model,
        colorway: colorway || null,
        category,
        style_code: styleCode || null,
        retail_price: retailPrice || null,
        description: description || null,
        tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
        hero_images: heroImages,
      });
      if (res.ok) toast.success("Saved.");
      else toast.error(res.message ?? "Save failed.");
    });

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4">
      <ImageUploader value={heroImages} onChange={setHeroImages} folder="products" label="Photos" hint="First is the cover" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelCls}>Brand</label>
          <input value={brand} onChange={(e) => setBrand(e.target.value)} className={field} />
        </div>
        <div>
          <label className={labelCls}>Model</label>
          <input value={model} onChange={(e) => setModel(e.target.value)} className={field} />
        </div>
        <div>
          <label className={labelCls}>Colorway</label>
          <input value={colorway} onChange={(e) => setColorway(e.target.value)} className={field} />
        </div>
        <div>
          <label className={labelCls}>Category</label>
          <select value={category} onChange={(e) => setCategory(e.target.value as Category)} className={field}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>Style code</label>
          <input value={styleCode} onChange={(e) => setStyleCode(e.target.value)} className={field} />
        </div>
        <div>
          <label className={labelCls}>Retail price</label>
          <input type="number" value={retailPrice} onChange={(e) => setRetailPrice(e.target.value)} className={cn(field, "tabular-nums")} />
        </div>
      </div>
      <div>
        <label className={labelCls}>Description</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={field} />
      </div>
      <div>
        <label className={labelCls}>Tags</label>
        <input value={tags} onChange={(e) => setTags(e.target.value)} className={field} />
      </div>
      <button onClick={save} disabled={isPending} className="rounded-md bg-primary px-5 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60">
        {isPending ? "Saving…" : "Save details"}
      </button>
    </section>
  );
}

function UnitCard({ unit, onDone }: { unit: AdminUnit; onDone: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [askingPrice, setAskingPrice] = useState(String(unit.asking_price));
  const [costBasis, setCostBasis] = useState(unit.cost_basis != null ? String(unit.cost_basis) : "");
  const [notes, setNotes] = useState(unit.condition_notes ?? "");
  const [photos, setPhotos] = useState<string[]>(unit.unit_photos ?? []);

  const sold = unit.status === "sold";
  const removed = unit.status === "removed";

  const saveEdits = () =>
    startTransition(async () => {
      const res = await updateUnit(unit.id, {
        asking_price: askingPrice,
        cost_basis: costBasis || null,
        condition_notes: notes || null,
        unit_photos: photos,
      });
      if (res.ok) { toast.success("Unit updated."); setEditing(false); onDone(); }
      else toast.error(res.message ?? "Update failed.");
    });

  const doRemove = () =>
    startTransition(async () => {
      const res = await removeUnit(unit.id);
      if (res.ok) { toast.success("Unit removed."); onDone(); }
      else toast.error(res.message ?? "Remove failed.");
    });

  return (
    <div className={cn("rounded-xl border border-border bg-card p-3", (sold || removed) && "opacity-75")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-display text-sm uppercase text-foreground">{unit.size}</span>
        <ConditionBadge grade={unit.condition_grade as ConditionGrade} size="sm" />
        <span className="price text-sm font-semibold tabular-nums">${Number(unit.asking_price).toLocaleString()}</span>
        {unit.cost_basis != null && (
          <span className="text-xs text-muted-foreground tabular-nums">cost ${Number(unit.cost_basis).toLocaleString()}</span>
        )}
        <StatusPill status={unit.status} />
        <div className="ml-auto flex items-center gap-1">
          {!sold && !removed && (
            <>
              <MarkSoldDialog unitId={unit.id} size={unit.size} askingPrice={Number(unit.asking_price)} onDone={onDone} />
              <button onClick={() => setEditing((e) => !e)} className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" title="Edit">
                <Tag className="size-4" />
              </button>
              <button onClick={doRemove} disabled={isPending} className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-red-500" title="Remove">
                <Trash2 className="size-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {sold && (
        <p className="mt-2 text-xs text-muted-foreground">
          Sold {unit.sale_channel === "in_store" ? "in store" : "online"}
          {unit.sold_price != null && ` · $${Number(unit.sold_price).toLocaleString()}`}
          {unit.sold_price_estimated && " (estimated)"}
          {unit.sold_at && ` · ${new Date(unit.sold_at).toLocaleDateString()}`}
        </p>
      )}

      {editing && !sold && (
        <div className="mt-3 space-y-3 border-t border-border pt-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelCls}>Price</label>
              <input type="number" value={askingPrice} onChange={(e) => setAskingPrice(e.target.value)} className={cn(field, "tabular-nums")} />
            </div>
            <div>
              <label className={labelCls}>Cost (private)</label>
              <input type="number" value={costBasis} onChange={(e) => setCostBasis(e.target.value)} className={cn(field, "tabular-nums")} />
            </div>
          </div>
          {isUsedGrade(unit.condition_grade as ConditionGrade) && (
            <div>
              <label className={labelCls}>Condition notes</label>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={field} />
            </div>
          )}
          <ImageUploader value={photos} onChange={setPhotos} folder="units" label="Photos of the actual pair" />
          <button onClick={saveEdits} disabled={isPending} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60">
            {isPending ? "Saving…" : "Save unit"}
          </button>
        </div>
      )}
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    available: "bg-green-600/15 text-green-700",
    reserved: "bg-amber-500/15 text-amber-700",
    sold: "bg-muted text-muted-foreground",
    removed: "bg-muted text-muted-foreground line-through",
  };
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase", map[status] ?? "bg-muted")}>
      {status}
    </span>
  );
}

function AddUnitButton({ productId, onDone }: { productId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [size, setSize] = useState("");
  const [grade, setGrade] = useState<ConditionGrade>("DS");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("");
  const [notes, setNotes] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);

  const save = () =>
    startTransition(async () => {
      const res = await addUnit(productId, {
        size,
        condition_grade: grade,
        asking_price: price,
        cost_basis: cost || undefined,
        condition_notes: notes || undefined,
        unit_photos: photos,
      });
      if (res.ok) {
        toast.success("Unit added.");
        setOpen(false);
        setSize(""); setGrade("DS"); setPrice(""); setCost(""); setNotes(""); setPhotos([]);
        onDone();
      } else toast.error(res.message ?? "Add failed.");
    });

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:border-ring">
        <Plus className="size-3.5" /> Add unit
      </button>
    );
  }

  return (
    <div className="w-full rounded-xl border border-dashed border-border bg-card p-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div>
          <label className={labelCls}>Size</label>
          <input value={size} onChange={(e) => setSize(e.target.value)} className={field} placeholder="M 10" />
        </div>
        <div>
          <label className={labelCls}>Condition</label>
          <select value={grade} onChange={(e) => setGrade(e.target.value as ConditionGrade)} className={field}>
            {CONDITION_GRADES.map((g) => <option key={g} value={g}>{CONDITION_META[g].label}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls}>Price</label>
          <input type="number" value={price} onChange={(e) => setPrice(e.target.value)} className={cn(field, "tabular-nums")} />
        </div>
        <div>
          <label className={labelCls}>Cost</label>
          <input type="number" value={cost} onChange={(e) => setCost(e.target.value)} className={cn(field, "tabular-nums")} />
        </div>
      </div>
      {isUsedGrade(grade) && (
        <div className="mt-2">
          <label className={labelCls}>Condition notes</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={field} />
        </div>
      )}
      <div className="mt-2">
        <ImageUploader value={photos} onChange={setPhotos} folder="units" label="Photos" />
      </div>
      <div className="mt-3 flex gap-2">
        <button onClick={save} disabled={isPending} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60">
          {isPending ? "Adding…" : "Add unit"}
        </button>
        <button onClick={() => setOpen(false)} className="rounded-md border border-border px-4 py-2 text-sm">Cancel</button>
      </div>
    </div>
  );
}
