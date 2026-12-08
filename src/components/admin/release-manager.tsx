"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, Trash2, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ImageUploader } from "@/components/admin/image-uploader";
import { ProductImage } from "@/components/product/product-image";
import { createRelease, setReleaseStatus, deleteRelease } from "@/lib/actions/admin-releases";
import type { AdminRelease, ReleasePreorder } from "@/lib/queries/admin";

const field =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
const label = "mb-1 block text-xs font-medium text-foreground";

export type ReleaseWithPreorders = AdminRelease & { preorders: ReleasePreorder[] };

export function ReleaseManager({ releases }: { releases: ReleaseWithPreorders[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);

  return (
    <div className="space-y-4">
      {!adding ? (
        <button onClick={() => setAdding(true)} className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90">
          <Plus className="size-4" /> New drop
        </button>
      ) : (
        <NewReleaseForm onClose={() => setAdding(false)} onDone={() => { setAdding(false); router.refresh(); }} />
      )}

      <div className="space-y-3">
        {releases.map((r) => (
          <ReleaseCard key={r.id} release={r} onDone={() => router.refresh()} />
        ))}
      </div>
    </div>
  );
}

function NewReleaseForm({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [images, setImages] = useState<string[]>([]);
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [colorway, setColorway] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [sizes, setSizes] = useState("");
  const [releaseDate, setReleaseDate] = useState("");

  const save = () =>
    startTransition(async () => {
      const res = await createRelease({
        brand, model, colorway: colorway || undefined, description: description || undefined,
        imagePath: images[0], price,
        sizes: sizes.split(",").map((s) => s.trim()).filter(Boolean),
        releaseDate: releaseDate || undefined,
        status: "open",
      });
      if (res.ok) { toast.success("Drop created."); onDone(); }
      else toast.error(res.message ?? "Could not create drop.");
    });

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h2 className="mb-3 font-display text-sm uppercase tracking-widest text-foreground">New drop</h2>
      <ImageUploader value={images} onChange={setImages} folder="products" label="Drop image" hint="One image" max={1} />
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div><label className={label}>Brand</label><input className={field} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Jordan" /></div>
        <div><label className={label}>Model</label><input className={field} value={model} onChange={(e) => setModel(e.target.value)} placeholder="Air Jordan 4" /></div>
        <div><label className={label}>Colorway</label><input className={field} value={colorway} onChange={(e) => setColorway(e.target.value)} /></div>
        <div><label className={label}>Price</label><input type="number" className={cn(field, "tabular-nums")} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="220" /></div>
        <div><label className={label}>Sizes (comma-separated)</label><input className={field} value={sizes} onChange={(e) => setSizes(e.target.value)} placeholder="M 8, M 9, M 10, M 11" /></div>
        <div><label className={label}>Release date</label><input type="date" className={field} value={releaseDate} onChange={(e) => setReleaseDate(e.target.value)} /></div>
      </div>
      <div className="mt-3"><label className={label}>Description</label><textarea className={field} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
      <div className="mt-3 flex gap-2">
        <button onClick={save} disabled={isPending} className="rounded-md bg-primary px-5 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60">
          {isPending ? "Creating…" : "Create drop"}
        </button>
        <button onClick={onClose} className="rounded-md border border-border px-5 py-2 text-sm">Cancel</button>
      </div>
    </div>
  );
}

function ReleaseCard({ release, onDone }: { release: ReleaseWithPreorders; onDone: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  const changeStatus = (status: string) =>
    startTransition(async () => {
      const res = await setReleaseStatus(release.id, status);
      if (!res.ok) toast.error(res.message ?? "Failed.");
      else { toast.success(`Status → ${status}`); onDone(); }
    });

  const remove = () =>
    startTransition(async () => {
      const res = await deleteRelease(release.id);
      if (res.ok) { toast.success("Drop deleted."); onDone(); }
      else toast.error(res.message ?? "Delete failed.");
    });

  return (
    <div className={cn("rounded-xl border border-border bg-card p-3", isPending && "opacity-60")}>
      <div className="flex gap-3">
        <div className="size-16 shrink-0 overflow-hidden rounded-md">
          <ProductImage path={release.image_url} alt={release.model} brand={release.brand} label={release.model} sizes="64px" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] uppercase tracking-wider text-muted-foreground">{release.brand}</p>
          <h3 className="truncate text-sm font-medium text-foreground">{release.colorway ?? release.model}</h3>
          <p className="text-xs text-muted-foreground tabular-nums">
            ${Number(release.price).toLocaleString()} · {release.sizes.length} sizes · {release.preorderCount} pre-orders
          </p>
        </div>
        <div className="flex shrink-0 items-start gap-1">
          <select value={release.status} onChange={(e) => changeStatus(e.target.value)} className="rounded-md border border-input bg-background px-2 py-1 text-xs capitalize">
            <option value="upcoming">upcoming</option>
            <option value="open">open</option>
            <option value="closed">closed</option>
          </select>
          <button onClick={remove} className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-red-500" title="Delete drop"><Trash2 className="size-4" /></button>
        </div>
      </div>

      {release.preorderCount > 0 && (
        <div className="mt-3 border-t border-border/60 pt-2">
          <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
            Pickup list ({release.preorders.length})
          </button>
          {open && (
            <ul className="mt-2 space-y-1">
              {release.preorders.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span className="min-w-0 truncate">{p.customerEmail ?? "—"}{p.phone ? ` · ${p.phone}` : ""}</span>
                  <span className="shrink-0">{p.size ?? "—"} · ${Number(p.amount ?? 0).toLocaleString()} · {p.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
