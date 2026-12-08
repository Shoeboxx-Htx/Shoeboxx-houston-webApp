"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ImageUploader } from "@/components/admin/image-uploader";
import { ProductImage } from "@/components/product/product-image";
import { createDeal, setDealSold, setDealActive, deleteDeal } from "@/lib/actions/admin-deals";
import type { AdminDeal } from "@/lib/queries/admin";

const field =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function DealManager({ deals }: { deals: AdminDeal[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [images, setImages] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [brand, setBrand] = useState("");
  const [size, setSize] = useState("");
  const [price, setPrice] = useState("");
  const [original, setOriginal] = useState("");
  const [note, setNote] = useState("");

  const post = () =>
    startTransition(async () => {
      const res = await createDeal({
        title, brand: brand || undefined, size: size || undefined,
        price, originalPrice: original || undefined, note: note || undefined,
        imagePath: images[0],
      });
      if (res.ok) {
        toast.success("Deal posted.");
        setImages([]); setTitle(""); setBrand(""); setSize(""); setPrice(""); setOriginal(""); setNote("");
        router.refresh();
      } else toast.error(res.message ?? "Could not post.");
    });

  const act = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) router.refresh();
      else toast.error(res.message ?? "Failed.");
    });

  return (
    <div className="space-y-6">
      {/* Quick post */}
      <div className="rounded-xl border border-border bg-card p-4">
        <h2 className="mb-3 font-display text-sm uppercase tracking-widest text-foreground">Post a deal</h2>
        <ImageUploader value={images} onChange={setImages} folder="products" label="Photo" hint="One photo" max={1} />
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <input className={field} placeholder="Title (e.g. Jordan 1 Mocha, worn once)" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input className={field} placeholder="Brand (optional)" value={brand} onChange={(e) => setBrand(e.target.value)} />
          <input className={field} placeholder="Size (optional)" value={size} onChange={(e) => setSize(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <input type="number" className={cn(field, "tabular-nums")} placeholder="Price" value={price} onChange={(e) => setPrice(e.target.value)} />
            <input type="number" className={cn(field, "tabular-nums")} placeholder="Was (optional)" value={original} onChange={(e) => setOriginal(e.target.value)} />
          </div>
        </div>
        <input className={cn(field, "mt-3")} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <button onClick={post} disabled={isPending || !title || !price} className="mt-3 rounded-md bg-primary px-5 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60">
          {isPending ? "Posting…" : "Post deal"}
        </button>
      </div>

      {/* Live deals */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {deals.map((d) => (
          <div key={d.id} className={cn("overflow-hidden rounded-xl border border-border bg-card", !d.active && "opacity-50")}>
            <div className="relative">
              <ProductImage path={d.image_url} alt={d.title} brand={d.brand ?? undefined} label={d.title} sizes="200px" />
              {d.sold && <div className="absolute inset-0 flex items-center justify-center bg-black/60"><span className="rotate-[-12deg] font-display text-lg uppercase tracking-widest text-gold">Sold</span></div>}
            </div>
            <div className="p-2.5">
              <h3 className="line-clamp-1 text-sm font-medium text-foreground">{d.title}</h3>
              <p className="text-sm tabular-nums text-foreground">${Number(d.price).toLocaleString()}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                <button onClick={() => act(() => setDealSold(d.id, !d.sold))} className="rounded border border-border px-2 py-1 text-[11px] hover:bg-secondary">
                  {d.sold ? "Mark unsold" : "Mark sold"}
                </button>
                <button onClick={() => act(() => setDealActive(d.id, !d.active))} className="rounded border border-border px-2 py-1 text-[11px] hover:bg-secondary">
                  {d.active ? "Hide" : "Show"}
                </button>
                <button onClick={() => act(() => deleteDeal(d.id))} className="rounded border border-border px-2 py-1 text-[11px] text-red-500 hover:bg-secondary">
                  <Trash2 className="size-3" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
