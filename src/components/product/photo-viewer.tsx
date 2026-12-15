"use client";

import { useState, type PointerEvent } from "react";
import Image from "next/image";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { resolveImageUrl } from "@/lib/images";
import { cn } from "@/lib/utils";

const ZOOM = 2.5;

/**
 * Full-screen photo viewer. The site itself never zooms (see ViewportLock),
 * so this is where shoppers inspect a pair up close: tap to zoom in on that
 * spot, drag to look around, tap again to zoom out. Arrows or a sideways
 * swipe move between photos.
 */
export function PhotoViewer({
  images,
  index,
  onIndexChange,
  open,
  onOpenChange,
  alt,
}: {
  images: string[];
  index: number;
  onIndexChange: (i: number) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  alt: string;
}) {
  const [zoomed, setZoomed] = useState(false);
  const [origin, setOrigin] = useState({ x: 50, y: 50 });
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);

  const src = resolveImageUrl(images[index]);
  const count = images.length;

  const go = (delta: number) => {
    setZoomed(false);
    onIndexChange((index + delta + count) % count);
  };

  const pointToOrigin = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)),
      y: Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)),
    };
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    setStart({ x: e.clientX, y: e.clientY });
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    // While zoomed, the finger (or mouse) steers which part is in view.
    if (zoomed) setOrigin(pointToOrigin(e));
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    setStart(null);
    const moved = Math.hypot(dx, dy) > 12;
    if (!moved) {
      setOrigin(pointToOrigin(e));
      setZoomed((z) => !z);
    } else if (!zoomed && count > 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      go(dx < 0 ? 1 : -1);
    }
  };

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) setZoomed(false);
        onOpenChange(o);
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/95 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Popup className="fixed inset-0 z-50 flex flex-col bg-black outline-none data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0">
          <DialogPrimitive.Title className="sr-only">{alt}</DialogPrimitive.Title>
          <div className="flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 text-white">
            <span className="tnum text-sm text-white/70">
              {count > 1 ? `${index + 1} / ${count}` : ""}
            </span>
            <span className="text-xs text-white/60">
              {zoomed ? "Drag to look around · tap to zoom out" : "Tap to zoom"}
            </span>
            <DialogPrimitive.Close
              className="-mr-2 grid size-11 place-items-center rounded-full text-white hover:bg-white/10"
              aria-label="Close photos"
            >
              <X className="size-6" />
            </DialogPrimitive.Close>
          </div>

          <div
            className={cn(
              "relative flex-1 touch-none overflow-hidden select-none",
              zoomed ? "cursor-zoom-out" : "cursor-zoom-in",
            )}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => setStart(null)}
          >
            {src && (
              <div
                className="absolute inset-0 transition-transform duration-200 ease-out"
                style={{
                  transform: zoomed ? `scale(${ZOOM})` : "scale(1)",
                  transformOrigin: `${origin.x}% ${origin.y}%`,
                }}
              >
                <Image
                  src={src}
                  alt={`${alt} ${index + 1}`}
                  fill
                  sizes="100vw"
                  quality={90}
                  className="object-contain"
                  draggable={false}
                />
              </div>
            )}
          </div>

          {count > 1 && (
            <div className="flex items-center justify-center gap-6 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => go(-1)}
                className="grid size-12 place-items-center rounded-full border border-white/20 text-white hover:bg-white/10"
                aria-label="Previous photo"
              >
                <ChevronLeft className="size-6" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                className="grid size-12 place-items-center rounded-full border border-white/20 text-white hover:bg-white/10"
                aria-label="Next photo"
              >
                <ChevronRight className="size-6" />
              </button>
            </div>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
