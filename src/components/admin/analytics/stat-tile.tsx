import { cn } from "@/lib/utils";

export function StatTile({
  label,
  value,
  sub,
  className,
}: {
  label: string;
  value: string;
  sub?: string;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border border-border bg-card p-4", className)}>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
        {value}
      </p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

/** A ranked list of magnitudes as CSS bars (single series, direct-labeled). */
export function RankedBars({
  title,
  items,
  emptyLabel = "No sales yet",
}: {
  title: string;
  items: { label: string; count: number }[];
  emptyLabel?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h3 className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((it) => (
            <li key={it.label} className="flex items-center gap-3">
              <span className="w-24 shrink-0 truncate text-sm text-foreground">
                {it.label}
              </span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-[#B8801C]"
                  style={{ width: `${(it.count / max) * 100}%` }}
                />
              </div>
              <span className="w-6 shrink-0 text-right text-sm tabular-nums text-muted-foreground">
                {it.count}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
