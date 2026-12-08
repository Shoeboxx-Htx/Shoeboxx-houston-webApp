/**
 * Browser-side photo prep before upload (admin + seller forms).
 *
 * Phone photos are often 4–12 MB and carry EXIF metadata, including GPS
 * location. Re-drawing onto a canvas:
 *   - applies the EXIF rotation, so photos aren't sideways,
 *   - scales down to MAX_DIMENSION on the long edge (plenty for zoom),
 *   - re-encodes as JPEG (~0.3–0.8 MB),
 *   - drops ALL metadata, including location — a privacy win for sellers.
 */

export const MAX_DIMENSION = 2000;
const JPEG_QUALITY = 0.85;

/** A file the browser can't decode (e.g. HEIC on non-Apple browsers). */
export class UnsupportedImageError extends Error {
  constructor(fileName: string) {
    super(
      `"${fileName}" isn't a supported photo. Use JPG, PNG, or WebP — on iPhone, pick it from Photos (it converts automatically) or set Camera → Formats → Most Compatible.`,
    );
    this.name = "UnsupportedImageError";
  }
}

export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || /\.(jpe?g|png|webp|avif|heic|heif|gif)$/i.test(file.name);
}

export async function prepareImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new UnsupportedImageError(file.name);
  }

  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Your browser couldn't process this photo.");
  }
  // JPEG has no transparency: put cut-out PNGs on white, not black.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
  );
  if (!blob) throw new Error("Your browser couldn't process this photo.");
  return blob;
}

/** Image files from a paste event (screenshots, copied images). */
export function imagesFromClipboard(e: React.ClipboardEvent | ClipboardEvent): File[] {
  const items = Array.from(e.clipboardData?.items ?? []);
  return items
    .filter((i) => i.kind === "file" && i.type.startsWith("image/"))
    .map((i) => i.getAsFile())
    .filter((f): f is File => !!f);
}
