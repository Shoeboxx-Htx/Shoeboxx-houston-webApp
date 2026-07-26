import { cn } from "@/lib/utils";

/**
 * Typographic wordmark for site chrome. Echoes the logotype's structure —
 * off-white "SHOE" + metallic-gold "BOXX" + a HOUSTON plate — in the display
 * face. Crisp and responsive at any size (the raster logos carry baked
 * backgrounds and are reserved for the hero / light panels).
 *
 * `onDark` forces the "Shoe" + "Houston" text light regardless of theme — use
 * it whenever the wordmark sits on a dark surface inside the light admin theme.
 */
export function Wordmark({
  className,
  houston = true,
  onDark = false,
}: {
  className?: string;
  houston?: boolean;
  onDark?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex flex-col font-display uppercase leading-[0.82]",
        className,
      )}
    >
      <span className="flex items-baseline tracking-tight">
        <span className={onDark ? "text-[#f5f3ef]" : "text-foreground"}>Shoe</span>
        <span className="text-metallic">Boxx</span>
      </span>
      {houston && (
        <span
          className={cn(
            "mt-[0.15em] pl-[0.1em] text-[0.28em] font-normal tracking-[0.62em]",
            onDark ? "text-white/60" : "text-muted-foreground",
          )}
        >
          Houston
        </span>
      )}
    </span>
  );
}
