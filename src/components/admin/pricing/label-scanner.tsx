"use client";

import { useRef, useTransition } from "react";
import { ScanLine } from "lucide-react";
import { toast } from "sonner";
import { readLabelAction } from "@/lib/actions/admin-pricing";
import type { LabelRead } from "@/lib/pricing/engine";

/** Claude reads images best at about this long edge; also keeps the upload small. */
const MAX_EDGE = 1568;

async function toJpegBase64(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser couldn't process this photo.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1] ?? "";
}

/**
 * Photograph a box label or hang tag: fills brand, model, colorway, style
 * code, size and retail, and drafts the description. Staff review before saving.
 */
export function LabelScanner({ onRead }: { onRead: (r: LabelRead) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();

  const onFile = (file: File | undefined) => {
    if (!file) return;
    start(async () => {
      try {
        const data = await toJpegBase64(file);
        const res = await readLabelAction({ data, mediaType: "image/jpeg" });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        if (!res.found_label) {
          toast.error("No label found in that photo — get closer to the sticker.");
          return;
        }
        onRead(res);
        toast.success("Label read — check the fields before saving.");
      } catch {
        toast.error("That photo couldn't be read. Try again.");
      } finally {
        if (input.current) input.current.value = "";
      }
    });
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={pending}
        className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-60"
      >
        <ScanLine className="size-4" />
        {pending ? "Reading label…" : "Scan box label"}
      </button>
    </>
  );
}
