import { cn } from "@/lib/utils";

/** Honest scarcity marker — shown only when a product has exactly one unit. */
export function ScarcityTag({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-gold/40 bg-black/40 px-2 py-0.5 font-display text-[10px] uppercase tracking-widest text-gold backdrop-blur-sm",
        className,
      )}
    >
      <span aria-hidden className="size-1 rounded-full bg-gold" />
      1 of 1
    </span>
  );
}
