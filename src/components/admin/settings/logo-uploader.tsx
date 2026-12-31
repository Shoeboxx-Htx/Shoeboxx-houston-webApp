"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useCoarsePointer } from "@/hooks/use-coarse-pointer";
import { createSignedUpload } from "@/lib/actions/uploads";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { resolveImageUrl } from "@/lib/images";
import { PRODUCT_IMAGES_BUCKET } from "@/lib/constants";
import { imagesFromClipboard } from "@/lib/image-prep";
import { LOGO_ACCEPT, prepareLogo } from "@/lib/logo-prep";

async function upload(file: File): Promise<string> {
  const blob = await prepareLogo(file);
  const signed = await createSignedUpload({ ext: "png", folder: "brand" });
  if (!signed.ok) throw new Error(signed.error);
  const { error } = await createSupabaseBrowserClient()
    .storage.from(PRODUCT_IMAGES_BUCKET)
    .uploadToSignedUrl(signed.path, signed.token, blob, { contentType: "image/png" });
  const url = error ? null : resolveImageUrl(signed.path);
  if (!url) throw new Error("The logo didn't upload. Try again.");
  return url;
}

/**
 * The shop's logo: drop a file, choose one from the device, or paste. The file
 * is stored right away, but the site only changes once the settings are saved.
 */
export function LogoUploader({
  value,
  savedValue,
  onChange,
  onBusyChange,
}: {
  /** Logo address, or "" for the built-in wordmark. */
  value: string;
  /** What the live site uses now, to show when there's something to save. */
  savedValue: string;
  onChange: (url: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const isTouch = useCoarsePointer();

  async function handleFiles(files: File[]) {
    if (busy || files.length === 0) return;
    if (files.length > 1) {
      toast.error("Add one logo file at a time.");
      return;
    }
    setBusy(true);
    onBusyChange(true);
    try {
      onChange(await upload(files[0]));
    } catch (err) {
      console.error("[logo] upload failed", err);
      toast.error(err instanceof Error ? err.message : "The logo didn't upload. Try again.");
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  const choose = () => inputRef.current?.click();

  return (
    <div className="space-y-1" role="group" aria-label="Logo">
      <span className="text-sm font-medium text-foreground">Logo</span>
      <div
        onPaste={(e) => {
          const files = imagesFromClipboard(e);
          if (!files.length) return;
          e.preventDefault();
          void handleFiles(files);
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDropActive(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropActive(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDropActive(false);
          void handleFiles(Array.from(e.dataTransfer.files));
        }}
        className={cn(
          "rounded-xl border-2 border-dashed p-2 transition-colors",
          dropActive ? "border-primary bg-primary/5" : "border-border",
        )}
      >
        {value && !busy ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {/* On the storefront's black, so a dark logo that would vanish shows up here first. */}
            <div className="flex h-24 flex-1 items-center justify-center rounded-lg bg-[#0a0a0a] p-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- older logos can be on any https host */}
              <img src={value} alt="Your logo" className="max-h-full max-w-full object-contain" />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={choose}
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-secondary"
              >
                <ImagePlus className="size-4" /> Replace
              </button>
              <button
                type="button"
                onClick={() => onChange("")}
                className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                Remove
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={choose}
            disabled={busy}
            className="flex h-24 w-full flex-col items-center justify-center gap-1.5 rounded-lg px-4 text-center text-muted-foreground hover:bg-secondary/50"
          >
            {busy ? <Loader2 className="size-6 animate-spin" /> : <ImagePlus className="size-6" />}
            <span className="text-sm font-medium text-foreground">
              {busy ? "Uploading…" : isTouch ? "Tap to choose your logo" : "Drag your logo here, or click to choose a file"}
            </span>
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {value !== savedValue && !busy
          ? value
            ? "Shown on the site’s black background. Press Save settings to put it on the site."
            : "Press Save settings to go back to the shop name in the built-in lettering."
          : "PNG, JPG, WebP or SVG. A see-through background looks best, since the site is black. Without a logo, the site shows the built-in lettering."}
      </p>
      <input
        ref={inputRef}
        type="file"
        accept={LOGO_ACCEPT}
        className="hidden"
        aria-label="Logo file"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void handleFiles(files);
        }}
      />
    </div>
  );
}
