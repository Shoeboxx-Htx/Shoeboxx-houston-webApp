import { cn } from "@/lib/utils";

export function formatUsd(amount: number, cents = false): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(amount);
}

/**
 * Price display. Prices are the site's typographic heroes: tabular figures,
 * optionally the metallic-gold treatment for the hero moment.
 */
export function Price({
  amount,
  from = false,
  metallic = false,
  size = "md",
  className,
}: {
  amount: number;
  /** Prefix with "From" when a product has multiple units at different prices. */
  from?: boolean;
  metallic?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const sizes: Record<string, string> = {
    sm: "text-sm",
    md: "text-base",
    lg: "text-2xl",
    xl: "text-4xl sm:text-5xl",
  };
  return (
    <span className={cn("price inline-flex items-baseline gap-1.5", className)}>
      {from && (
        <span className="text-[0.65em] font-medium uppercase tracking-wider text-muted-foreground">
          From
        </span>
      )}
      <span
        className={cn(
          "font-semibold tracking-tight tabular-nums",
          sizes[size],
          metallic && "text-metallic",
        )}
      >
        {formatUsd(amount)}
      </span>
    </span>
  );
}

/** "$180 retail — our price $150" comparison. */
export function RetailCompare({
  retail,
  ours,
  savingsPct,
  className,
}: {
  retail: number;
  ours: number;
  savingsPct: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm",
        className,
      )}
    >
      <span className="price tabular-nums text-muted-foreground line-through decoration-muted-foreground/50">
        {formatUsd(retail)} retail
      </span>
      <span className="text-muted-foreground">—</span>
      <span className="price font-semibold tabular-nums text-foreground">
        our price {formatUsd(ours)}
      </span>
      <span className="rounded-full border border-gold/30 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold">
        Save {savingsPct}%
      </span>
    </div>
  );
}
