import { Photo } from "@/components/product/photo";
import { cn } from "@/lib/utils";
import { resolveImageUrl, SHIMMER_BLUR } from "@/lib/images";

/**
 * Product/unit image with a branded fallback tile when no photo exists yet
 * (the owner adds real photos photo-first from admin). The placeholder is
 * designed, not broken-looking: a dark tile with the brand + model set in the
 * display face and a faint lace motif.
 */
export function ProductImage({
  path,
  alt,
  brand,
  label,
  sizes = "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw",
  priority = false,
  className,
}: {
  path?: string | null;
  alt: string;
  brand?: string;
  label?: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
}) {
  const src = resolveImageUrl(path);

  return (
    <div className={cn("relative aspect-square overflow-hidden bg-card", className)}>
      {src ? (
        <Photo
          key={src}
          src={src}
          fallback={<PlaceholderTile brand={brand} label={label ?? alt} />}
          alt={alt}
          fill
          sizes={sizes}
          placeholder="blur"
          blurDataURL={SHIMMER_BLUR}
          priority={priority}
          className="object-cover"
        />
      ) : (
        <PlaceholderTile brand={brand} label={label ?? alt} />
      )}
    </div>
  );
}

function PlaceholderTile({ brand, label }: { brand?: string; label: string }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden bg-[radial-gradient(120%_100%_at_50%_0%,#262626_0%,#1b1b1b_60%,#171717_100%)] p-4 text-center">
      {/* faint ghost initial */}
      <span
        aria-hidden
        className="pointer-events-none absolute -bottom-6 select-none font-display text-[9rem] leading-none text-white/[0.03]"
      >
        {(brand ?? "SBX").slice(0, 3).toUpperCase()}
      </span>

      {brand && (
        <span className="relative font-display text-xs uppercase tracking-[0.2em] text-gold/80">
          {brand}
        </span>
      )}
      <span className="relative mt-1 line-clamp-3 max-w-[85%] font-display text-sm uppercase leading-tight tracking-wide text-foreground/80">
        {label}
      </span>

      {/* lace stitch */}
      <svg
        viewBox="0 0 120 8"
        className="relative mt-3 h-2 w-20 opacity-70"
        aria-hidden
      >
        <path
          d="M0 4 C 15 0, 30 8, 45 4 S 75 0, 90 4 S 120 8, 120 4"
          fill="none"
          stroke="var(--gold)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
