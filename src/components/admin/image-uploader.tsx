"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  Star,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useCoarsePointer } from "@/hooks/use-coarse-pointer";
import { createSignedUpload } from "@/lib/actions/uploads";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { resolveImageUrl } from "@/lib/images";
import { PRODUCT_IMAGES_BUCKET } from "@/lib/constants";
import { imagesFromClipboard, isImageFile, prepareImage } from "@/lib/image-prep";

/**
 * Admin photo manager: pick from the camera roll / file picker, take a photo
 * (phones), drag & drop or paste (desktop). Photos are resized + stripped of
 * metadata in the browser, then uploaded straight to Storage via a one-time
 * signed URL. The first photo is the cover; tiles can be reordered with the
 * arrow buttons (touch) or by dragging (desktop).
 */
export function ImageUploader({
  value,
  onChange,
  folder,
  label,
  hint,
  max,
  disabled = false,
}: {
  value: string[];
  onChange: (paths: string[]) => void;
  folder: "products" | "units";
  label?: string;
  hint?: string;
  /** Maximum number of photos (e.g. 1 for deals/drops). Unlimited if omitted. */
  max?: number;
  /** View-only: show photos, hide every add/remove/reorder control. */
  disabled?: boolean;
}) {
  const pickRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [dropActive, setDropActive] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const isTouch = useCoarsePointer();

  // Uploads finish after the user may have removed/reordered photos: always
  // merge into the latest list, never a stale closure.
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);


  const remaining = max == null ? Infinity : Math.max(0, max - value.length - uploading);
  const canAdd = !disabled && remaining > 0;

  async function uploadOne(file: File): Promise<string | null> {
    const blob = await prepareImage(file); // throws a friendly error if unsupported
    const signed = await createSignedUpload({ ext: "jpg", folder });
    if (!signed.ok) throw new Error(signed.error);
    const { error } = await createSupabaseBrowserClient()
      .storage.from(PRODUCT_IMAGES_BUCKET)
      .uploadToSignedUrl(signed.path, signed.token, blob, { contentType: "image/jpeg" });
    if (error) throw new Error(`Upload failed: ${file.name}`);
    return signed.path;
  }

  async function handleFiles(input: FileList | File[]) {
    const all = Array.from(input);
    const images = all.filter(isImageFile);
    if (images.length < all.length) toast.error("Only photos can be added here.");
    const list = images.slice(0, remaining === Infinity ? undefined : remaining);
    if (images.length > list.length) {
      toast.error(`Only ${max} photo${max === 1 ? "" : "s"} allowed here.`);
    }
    if (list.length === 0) return;

    setUploading((n) => n + list.length);
    try {
      const results = await Promise.all(
        list.map((f) =>
          uploadOne(f).catch((err: unknown) => {
            console.error("[upload] failed", err);
            toast.error(err instanceof Error ? err.message : `Upload failed: ${f.name}`);
            return null;
          }),
        ),
      );
      const added = results.filter((p): p is string => !!p);
      if (added.length) {
        onChange([...valueRef.current, ...added]);
        toast.success(`${added.length} photo${added.length === 1 ? "" : "s"} added`);
      }
    } finally {
      setUploading((n) => Math.max(0, n - list.length));
    }
  }

  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= value.length || from === to) return;
    const next = [...value];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };

  const isFileDrag = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

  return (
    <div>
      {label && (
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <span className="font-display text-xs uppercase tracking-widest text-foreground">
            {label}
          </span>
          {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
        </div>
      )}

      <div
        tabIndex={0}
        onPaste={(e) => {
          const files = imagesFromClipboard(e);
          if (files.length) {
            e.preventDefault();
            handleFiles(files);
          }
        }}
        onDragOver={(e) => {
          if (!isFileDrag(e)) return;
          e.preventDefault();
          setDropActive(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropActive(false);
        }}
        onDrop={(e) => {
          if (!isFileDrag(e)) return;
          e.preventDefault();
          setDropActive(false);
          if (canAdd) handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "rounded-xl border-2 border-dashed p-2 outline-none transition-colors focus-visible:border-ring",
          dropActive ? "border-primary bg-primary/5" : "border-border",
        )}
      >
        {disabled && value.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">No photos yet.</p>
        ) : value.length === 0 && uploading === 0 ? (
          <button
            type="button"
            onClick={() => pickRef.current?.click()}
            disabled={!canAdd}
            className="flex w-full flex-col items-center justify-center gap-2 rounded-lg px-4 py-8 text-center text-muted-foreground hover:bg-secondary/50"
          >
            <ImagePlus className="size-7" />
            <span className="text-sm font-medium text-foreground">
              {isTouch ? "Tap to add photos" : "Drag photos here, or click to choose"}
            </span>
            <span className="text-xs">
              {isTouch ? "From your camera roll or camera" : "You can also paste a copied image"}
            </span>
          </button>
        ) : (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {value.map((path, i) => (
              <li
                key={path}
                draggable={!isTouch && !disabled}
                onDragStart={(e) => {
                  setDragIndex(i);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  if (dragIndex === null) return;
                  e.preventDefault();
                }}
                onDrop={(e) => {
                  if (dragIndex === null) return;
                  e.preventDefault();
                  e.stopPropagation();
                  move(dragIndex, i);
                  setDragIndex(null);
                }}
                onDragEnd={() => setDragIndex(null)}
                className={cn(
                  "relative aspect-square overflow-hidden rounded-lg border border-border bg-muted",
                  !isTouch && "cursor-grab active:cursor-grabbing",
                  dragIndex === i && "opacity-40",
                )}
              >
                <Image
                  src={resolveImageUrl(path) ?? ""}
                  alt={`Photo ${i + 1}`}
                  fill
                  sizes="(max-width: 640px) 33vw, 160px"
                  unoptimized
                  className="pointer-events-none object-cover"
                />
                {i === 0 && (
                  <span className="absolute left-1 top-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold">
                    Cover
                  </span>
                )}
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => remove(i)}
                    aria-label={`Remove photo ${i + 1}`}
                    className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-red-600"
                  >
                    <X className="size-4" />
                  </button>
                )}
                {/* Always-visible controls (no hover on phones). */}
                {!disabled && value.length > 1 && (
                  <div className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => move(i, i - 1)}
                      disabled={i === 0}
                      aria-label={`Move photo ${i + 1} earlier`}
                      className="flex size-7 items-center justify-center rounded-full bg-black/70 text-white disabled:opacity-0"
                    >
                      <ChevronLeft className="size-4" />
                    </button>
                    {i !== 0 && (
                      <button
                        type="button"
                        onClick={() => move(i, 0)}
                        aria-label={`Make photo ${i + 1} the cover`}
                        className="flex h-7 items-center gap-1 rounded-full bg-black/70 px-2 text-[10px] font-semibold text-white hover:text-gold"
                      >
                        <Star className="size-3" /> Cover
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => move(i, i + 1)}
                      disabled={i === value.length - 1}
                      aria-label={`Move photo ${i + 1} later`}
                      className="flex size-7 items-center justify-center rounded-full bg-black/70 text-white disabled:opacity-0"
                    >
                      <ChevronRight className="size-4" />
                    </button>
                  </div>
                )}
              </li>
            ))}
            {Array.from({ length: uploading }).map((_, i) => (
              <li
                key={`up-${i}`}
                className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-border bg-muted text-muted-foreground"
              >
                <Loader2 className="size-5 animate-spin" />
                <span className="text-[10px]">Uploading…</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Empty + desktop: the drop zone itself is the button, no duplicate. */}
      {canAdd && (value.length > 0 || uploading > 0 || isTouch) && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => pickRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-secondary"
          >
            <ImagePlus className="size-4" />
            {isTouch ? "Choose from photos" : "Choose photos"}
          </button>
          {isTouch && (
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-secondary"
            >
              <Camera className="size-4" />
              Take photo
            </button>
          )}
        </div>
      )}
      {!disabled && value.length > 1 && (
        <p className="mt-1.5 text-xs text-muted-foreground">
          {isTouch ? "Use the arrows to reorder." : "Drag to reorder."} The first photo is the cover.
        </p>
      )}

      {/* Camera roll / file picker: no `capture`, so phones offer the library. */}
      <input
        ref={pickRef}
        type="file"
        accept="image/*"
        multiple={max !== 1}
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {/* Camera only (phones). */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
