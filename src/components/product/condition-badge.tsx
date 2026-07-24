import { cn } from "@/lib/utils";
import { CONDITION_META, type ConditionGrade } from "@/lib/constants";

/**
 * The condition badge system — brand vocabulary used identically on cards,
 * product pages, and admin. DS = the gold (deadstock) treatment; used grades =
 * clean monochrome with the grade prominent.
 */
export function ConditionBadge({
  grade,
  size = "md",
  className,
}: {
  grade: ConditionGrade;
  size?: "sm" | "md";
  className?: string;
}) {
  const meta = CONDITION_META[grade];
  const isGold = meta.treatment === "gold";

  return (
    <span
      title={meta.meaning}
      className={cn(
        "inline-flex select-none items-center gap-1 rounded-full font-display uppercase leading-none tracking-wide",
        size === "sm" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs",
        isGold
          ? "bg-metallic text-black shadow-[0_1px_0_rgba(0,0,0,0.25)] ring-1 ring-[var(--gold-deep)]/40"
          : "border border-border bg-card text-foreground/90",
        className,
      )}
    >
      {!isGold && meta.used && (
        <span
          aria-hidden
          className="size-1.5 rounded-full bg-muted-foreground/70"
        />
      )}
      {meta.label}
    </span>
  );
}

/** A row of distinct condition badges (e.g. for a card with mixed stock). */
export function ConditionBadgeRow({
  grades,
  size = "sm",
  className,
}: {
  grades: ConditionGrade[];
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      {grades.map((g) => (
        <ConditionBadge key={g} grade={g} size={size} />
      ))}
    </div>
  );
}
