"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useCoarsePointer } from "@/hooks/use-coarse-pointer";
import { createInquiryPhotoUpload } from "@/lib/actions/inquiry-uploads";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { INQUIRY_PHOTOS_BUCKET, MAX_INQUIRY_PHOTOS } from "@/lib/constants";
import { imagesFromClipboard, isImageFile, prepareImage } from "@/lib/image-prep";

interface Photo {
  path: string;
  /** Local object URL of the prepared image (the bucket is private). */
  preview: string;
}

/**
 * Photos for a Sell/Trade offer. Each photo is resized + stripped of metadata
 * in the browser, then uploaded to the PRIVATE inquiry-photos bucket via a
 * one-time signed URL. The chosen paths are submitted with the form as hidden
 * `photos` fields. Remount (change `key`) to clear after a successful submit.
 */
export function SellerPhotoPicker({
  onBusyChange,
}: {
  onBusyChange?: (busy: boolean) => void;
}) {
  const pickRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploading, setUploading] = useState(0);
  const isTouch = useCoarsePointer();
  const [dropActive, setDropActive] = useState(false);

  useEffect(() => {
    onBusyChange?.(uploading > 0);
  }, [uploading, onBusyChange]);

  // Free the preview object URLs when the picker goes away.
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(
    () => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.preview)),
    [],
  );

  const remaining = Math.max(0, MAX_INQUIRY_PHOTOS - photos.length - uploading);

  async function uploadOne(file: File): Promise<Photo> {
    const blob = await prepareImage(file);
    const slot = await createInquiryPhotoUpload();
    if (!slot.ok) throw new Error(slot.error);
    const { error } = await createSupabaseBrowserClient()
      .storage.from(INQUIRY_PHOTOS_BUCKET)
      .uploadToSignedUrl(slot.path, slot.token, blob, { contentType: "image/jpeg" });
    if (error) throw new Error(`Couldn't upload ${file.name}. Try again.`);
    return { path: slot.path, preview: URL.createObjectURL(blob) };
  }

  async function handleFiles(input: FileList | File[]) {
    const images = Array.from(input).filter(isImageFile);
    const list = images.slice(0, remaining);
    if (images.length > list.length) {
      toast.error(`You can add up to ${MAX_INQUIRY_PHOTOS} photos.`);
    }
    if (list.length === 0) return;
    setUploading((n) => n + list.length);
    try {
      const results = await Promise.all(
        list.map((f) =>
          uploadOne(f).catch((err: unknown) => {
            toast.error(err instanceof Error ? err.message : "Upload failed.");
            return null;
          }),
        ),
      );
      const added = results.filter((p): p is Photo => !!p);
      if (added.length) setPhotos((prev) => [...prev, ...added]);
    } finally {
      setUploading((n) => Math.max(0, n - list.length));
    }
  }

  const remove = (path: string) =>
    setPhotos((prev) => {
      const gone = prev.find((p) => p.path === path);
      if (gone) URL.revokeObjectURL(gone.preview);
      return prev.filter((p) => p.path !== path);
    });

  return (
    <div
      onPaste={(e) => {
        const files = imagesFromClipboard(e);
        if (files.length) {
          e.preventDefault();
          handleFiles(files);
        }
      }}
    >
      {photos.map((p) => (
        <input key={p.path} type="hidden" name="photos" value={p.path} />
      ))}

      <div
        onDragOver={(e) => {
          if (!Array.from(e.dataTransfer.types).includes("Files")) return;
          e.preventDefault();
          setDropActive(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropActive(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDropActive(false);
          if (remaining > 0) handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "rounded-lg border-2 border-dashed p-2 transition-colors",
          dropActive ? "border-gold bg-gold/5" : "border-border",
        )}
      >
        {photos.length === 0 && uploading === 0 ? (
          <button
            type="button"
            onClick={() => pickRef.current?.click()}
            className="flex w-full flex-col items-center gap-1.5 rounded-md px-4 py-6 text-center text-muted-foreground hover:bg-card/60"
          >
            <ImagePlus className="size-6" />
            <span className="text-sm text-foreground">
              {isTouch ? "Tap to add photos" : "Drag photos here, or click to choose"}
            </span>
            <span className="text-xs">
              Up to {MAX_INQUIRY_PHOTOS}: all sides, soles, box, tags, any flaws
            </span>
          </button>
        ) : (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {photos.map((p, i) => (
              <li key={p.path} className="relative aspect-square overflow-hidden rounded-md border border-border">
                {/* Local blob preview — next/image can't optimize blob: URLs. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.preview} alt={`Your photo ${i + 1}`} className="size-full object-cover" />
                <button
                  type="button"
                  onClick={() => remove(p.path)}
                  aria-label={`Remove photo ${i + 1}`}
                  className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-red-600"
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
            {Array.from({ length: uploading }).map((_, i) => (
              <li
                key={`up-${i}`}
                className="flex aspect-square items-center justify-center rounded-md border border-border bg-card/60"
              >
                <Loader2 className="size-5 animate-spin text-muted-foreground" />
              </li>
            ))}
          </ul>
        )}
      </div>

      {remaining > 0 && (photos.length > 0 || uploading > 0 || isTouch) && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => pickRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground hover:border-gold/50 hover:text-foreground"
          >
            <ImagePlus className="size-4" /> {isTouch ? "Choose from photos" : "Add more"}
          </button>
          {isTouch && (
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground hover:border-gold/50 hover:text-foreground"
            >
              <Camera className="size-4" /> Take photo
            </button>
          )}
        </div>
      )}

      <input
        ref={pickRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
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
