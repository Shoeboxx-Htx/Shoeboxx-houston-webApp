/**
 * Browser-side logo prep before upload (Settings > Shop).
 *
 * Unlike photos (image-prep.ts) a logo keeps its transparent background, so it
 * is saved as PNG. Empty transparent edges are cut off, because the site sizes
 * logos by height and a padded file would look tiny. SVGs become PNGs too: an
 * uploaded SVG can carry scripts, a PNG can't.
 */

/** Largest saved size: sharp at 3x where the site shows it (48px tall). */
export const LOGO_MAX_WIDTH = 960;
export const LOGO_MAX_HEIGHT = 240;
/** Working size for finding the edges; keeps huge files from eating memory. */
const WORK_MAX = 2000;

export const LOGO_ACCEPT = "image/png,image/jpeg,image/webp,image/avif,image/svg+xml";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The smallest box holding every visible pixel, or null if there are none. */
export function visibleBounds(rgba: Uint8ClampedArray, width: number, height: number): Box | null {
  let left = width;
  let right = -1;
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] <= 8) continue; // ignore near-invisible specks
      if (x < left) left = x;
      if (x > right) right = x;
      if (top < 0) top = y;
      bottom = y;
    }
  }
  if (right < 0) return null;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** Scale to fit inside maxWidth x maxHeight, keeping the shape. Never enlarges. */
export function fitWithin(width: number, height: number, maxWidth: number, maxHeight: number) {
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser couldn't process this image.");
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

export async function prepareLogo(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    // An <img> (not createImageBitmap) because it can also read SVG files.
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw new Error(`"${file.name}" couldn't be opened. Use a PNG, JPG, WebP or SVG file.`);
    }

    // Some SVGs carry no size of their own; small ones can be drawn larger.
    let { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) [w, h] = [LOGO_MAX_WIDTH, LOGO_MAX_WIDTH];
    if (file.type === "image/svg+xml") {
      const up = Math.max(1, WORK_MAX / Math.max(w, h));
      [w, h] = [w * up, h * up];
    }
    const work = fitWithin(w, h, WORK_MAX, WORK_MAX);
    const full = makeCanvas(work.width, work.height);
    full.ctx.drawImage(img, 0, 0, work.width, work.height);

    const box = visibleBounds(
      full.ctx.getImageData(0, 0, work.width, work.height).data,
      work.width,
      work.height,
    );
    if (!box) throw new Error(`"${file.name}" looks empty. Pick another file.`);

    const out = fitWithin(box.width, box.height, LOGO_MAX_WIDTH, LOGO_MAX_HEIGHT);
    const final = makeCanvas(out.width, out.height);
    final.ctx.drawImage(full.canvas, box.x, box.y, box.width, box.height, 0, 0, out.width, out.height);

    const blob = await new Promise<Blob | null>((resolve) => final.canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Your browser couldn't process this image.");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
