"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { Camera, X, Loader2, Star } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { createSignedUpload } from "@/lib/actions/uploads";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { resolveImageUrl } from "@/lib/images";
import { PRODUCT_IMAGES_BUCKET } from "@/lib/constants";

const ACCEPT = "image/png,image/jpeg,image/webp,image/avif";

export function ImageUploader({
  value,
  onChange,
  folder,
  label,
  hint,
}: {
  value: string[];
  onChange: (paths: string[]) => void;
  folder: "products" | "units";
  label?: string;
  hint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [dragOver, setDragOver] = useState(false);

  async function uploadOne(file: File): Promise<string | null> {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
    const signed = await createSignedUpload({ ext, folder });
    if (!signed.ok) {
      toast.error(signed.error);
      return null;
    }
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.storage
      .from(PRODUCT_IMAGES_BUCKET)
      .uploadToSignedUrl(signed.path, signed.token, file);
    if (error) {
      toast.error(`Upload failed: ${file.name}`);
      return null;
    }
    return signed.path;
  }

  async function handleFiles(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (list.length === 0) return;
    setUploading((n) => n + list.length);
    try {
      // Per-file catch so one failure can't reject the batch and strand the
      // spinner; finally guarantees the count is always cleared.
      const results = await Promise.all(
        list.map((f) =>
          uploadOne(f).catch((err) => {
            console.error("[upload] failed", err);
            toast.error(`Upload failed: ${f.name}`);
            return null;
          }),
        ),
      );
      const added = results.filter((p): p is string => !!p);
      if (added.length) onChange([...value, ...added]);
    } finally {
      setUploading((n) => Math.max(0, n - list.length));
    }
  }

  const remove = (path: string) => onChange(value.filter((p) => p !== path));
  const makeCover = (path: string) =>
    onChange([path, ...value.filter((p) => p !== path)]);

  return (
    <div>
      {label && (
        <div className="mb-2 flex items-baseline justify-between">
          <span className="font-display text-xs uppercase tracking-widest text-foreground">
            {label}
          </span>
          {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "grid grid-cols-3 gap-2 rounded-xl border border-dashed p-2 sm:grid-cols-4",
          dragOver ? "border-gold bg-gold/5" : "border-border",
        )}
      >
        {value.map((path, i) => (
          <div
            key={path}
            className="group relative aspect-square overflow-hidden rounded-lg border border-border"
          >
            <Image
              src={resolveImageUrl(path) ?? ""}
              alt=""
              fill
              sizes="120px"
              unoptimized
              className="object-cover"
            />
            {i === 0 && (
              <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[9px] font-semibold uppercase tracking-wide text-gold">
                Cover
              </span>
            )}
            <div className="absolute inset-x-0 bottom-0 flex justify-between bg-gradient-to-t from-black/70 to-transparent p-1 opacity-0 transition-opacity group-hover:opacity-100">
              {i !== 0 ? (
                <button
                  type="button"
                  onClick={() => makeCover(path)}
                  title="Make cover"
                  className="rounded bg-black/50 p-1 text-white hover:text-gold"
                >
                  <Star className="size-3" />
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => remove(path)}
                title="Remove"
                className="rounded bg-black/50 p-1 text-white hover:text-red-400"
              >
                <X className="size-3" />
              </button>
            </div>
          </div>
        ))}

        {Array.from({ length: uploading }).map((_, i) => (
          <div
            key={`up-${i}`}
            className="flex aspect-square items-center justify-center rounded-lg border border-border bg-muted"
          >
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ))}

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-muted-foreground transition-colors hover:border-gold/50 hover:text-foreground"
        >
          <Camera className="size-5" />
          <span className="text-[11px]">Add</span>
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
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
