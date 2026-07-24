import { cn } from "@/lib/utils";

/**
 * Typographic wordmark for site chrome. Echoes the logotype's structure —
 * off-white "SHOE" + metallic-gold "BOXX" + a HOUSTON plate — in the display
 * face. Crisp and responsive at any size (the raster logos carry baked
 * backgrounds and are reserved for the hero / light panels).
 */
export function Wordmark({
  className,
  houston = true,
}: {
  className?: string;
  houston?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex flex-col font-display uppercase leading-[0.82]",
        className,
      )}
    >
      <span className="flex items-baseline tracking-tight">
        <span className="text-foreground">Shoe</span>
        <span className="text-metallic">Boxx</span>
      </span>
      {houston && (
        <span className="mt-[0.15em] pl-[0.1em] text-[0.28em] font-normal tracking-[0.62em] text-muted-foreground">
          Houston
        </span>
      )}
    </span>
  );
}
