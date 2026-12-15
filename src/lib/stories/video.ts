/**
 * Make a short vertical video (Reels / TikTok / Stories) in the browser from
 * a pair's photos: each photo with a slow zoom, the name and price, then the
 * story card as the last frame. No server, no upload, no extra service.
 *
 * Silent on purpose: add a sound inside Instagram or TikTok (their licensed
 * music can't be added from outside the app anyway).
 */

const W = 720;
const H = 1280;
const FPS = 30;
const PER_PHOTO = 1.8; // seconds
const END_CARD = 2.6; // seconds
const GOLD = "#c9a24b";

export interface VideoInput {
  photos: string[];
  /** The rendered story image (same origin), shown last. */
  endCard: Blob | null;
  title: string;
  price: number | null;
}

export interface VideoResult {
  blob: Blob;
  ext: "mp4" | "webm";
}

export function videoSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    typeof HTMLCanvasElement !== "undefined" &&
    "captureStream" in HTMLCanvasElement.prototype
  );
}

function pickMime(): { mime: string; ext: "mp4" | "webm" } | null {
  const options: { mime: string; ext: "mp4" | "webm" }[] = [
    { mime: "video/mp4;codecs=avc1", ext: "mp4" },
    { mime: "video/mp4", ext: "mp4" },
    { mime: "video/webm;codecs=vp9", ext: "webm" },
    { mime: "video/webm", ext: "webm" },
  ];
  return options.find((o) => MediaRecorder.isTypeSupported(o.mime)) ?? null;
}

async function loadBitmap(src: string | Blob): Promise<ImageBitmap | null> {
  try {
    const blob = typeof src === "string" ? await (await fetch(src, { mode: "cors" })).blob() : src;
    return await createImageBitmap(blob);
  } catch {
    return null; // skip a photo that can't load (never taint the canvas)
  }
}

function drawContain(ctx: CanvasRenderingContext2D, img: ImageBitmap, box: { x: number; y: number; w: number; h: number }, zoom: number) {
  const s = Math.min(box.w / img.width, box.h / img.height) * zoom;
  const w = img.width * s;
  const h = img.height * s;
  ctx.drawImage(img, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

export async function makeVideo(input: VideoInput, onProgress?: (p: number) => void): Promise<VideoResult> {
  if (!videoSupported()) throw new Error("This browser can't make videos. Try Safari or Chrome.");
  const type = pickMime();
  if (!type) throw new Error("This browser can't record video. Try Safari or Chrome.");

  const photos = (await Promise.all(input.photos.slice(0, 6).map((p) => loadBitmap(p)))).filter(
    (b): b is ImageBitmap => !!b,
  );
  const card = input.endCard ? await loadBitmap(input.endCard) : null;
  if (photos.length === 0 && !card) throw new Error("No photos to use. Add photos to the product first.");

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw the video.");

  const total = photos.length * PER_PHOTO + (card ? END_CARD : 0);
  const price = input.price != null ? `$${Math.round(input.price).toLocaleString("en-US")}` : "";

  const frame = (t: number) => {
    ctx.fillStyle = "#0a0a0a";
    ctx.fillRect(0, 0, W, H);
    const i = Math.floor(t / PER_PHOTO);
    if (i < photos.length) {
      const local = (t - i * PER_PHOTO) / PER_PHOTO; // 0..1
      // Light card behind the shoe, slow push-in, quick fade in.
      ctx.fillStyle = "#f2f0ea";
      ctx.beginPath();
      ctx.roundRect(40, 250, W - 80, 760, 28);
      ctx.fill();
      ctx.save();
      ctx.globalAlpha = Math.min(1, local * 5);
      drawContain(ctx, photos[i], { x: 60, y: 270, w: W - 120, h: 720 }, 1 + local * 0.08);
      ctx.restore();

      ctx.fillStyle = "#f5f3ef";
      ctx.font = "900 54px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "left";
      wrap(ctx, input.title.toUpperCase(), W - 100).forEach((l, n) => ctx.fillText(l, 50, 120 + n * 60));
      if (price) {
        ctx.fillStyle = GOLD;
        ctx.font = "900 92px system-ui, -apple-system, sans-serif";
        ctx.fillText(price, 50, 1140);
      }
      ctx.fillStyle = "#9a9a9a";
      ctx.font = "600 30px system-ui, -apple-system, sans-serif";
      ctx.fillText("Pickup today · link in bio", 50, 1205);
    } else if (card) {
      const local = (t - photos.length * PER_PHOTO) / END_CARD;
      ctx.save();
      ctx.globalAlpha = Math.min(1, local * 4);
      drawContain(ctx, card, { x: 0, y: 0, w: W, h: H }, 1);
      ctx.restore();
    }
  };

  frame(0);
  const stream = canvas.captureStream(FPS);
  const rec = new MediaRecorder(stream, { mimeType: type.mime, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  const done = new Promise<void>((resolve) => {
    rec.onstop = () => resolve();
  });

  rec.start(250);
  const start = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = (performance.now() - start) / 1000;
      if (t >= total) {
        frame(total - 0.001);
        resolve();
        return;
      }
      frame(t);
      onProgress?.(t / total);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  rec.stop();
  await done;
  stream.getTracks().forEach((tr) => tr.stop());
  photos.forEach((p) => p.close());
  card?.close();
  onProgress?.(1);

  return { blob: new Blob(chunks, { type: type.mime.split(";")[0] }), ext: type.ext };
}
