import Link from "next/link";
import { getWaitlist } from "@/lib/queries/admin";
import { requirePermission } from "@/lib/auth/profile";

export const dynamic = "force-dynamic";

export default async function WaitlistPage() {
  await requirePermission("manage_orders");
  const groups = await getWaitlist();
  const totalOpen = groups.reduce((n, g) => n + g.open.length, 0);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
          Waitlist
        </h1>
        <p className="text-sm text-muted-foreground">
          {totalOpen} open {totalOpen === 1 ? "request" : "requests"} · adding a
          matching unit auto-alerts them
        </p>
      </div>

      {groups.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-20 text-center text-sm text-muted-foreground">
          No waitlist entries yet.
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map((g) => (
            <div key={g.productId} className="rounded-xl border border-border bg-card p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <Link
                  href={`/admin/products/${g.productId}`}
                  className="font-medium text-foreground hover:text-gold"
                >
                  {g.label}
                </Link>
                <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium tabular-nums">
                  {g.open.length} waiting
                </span>
              </div>

              {g.open.length > 0 && (
                <ul className="space-y-1.5">
                  {g.open.map((e, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate text-foreground">{e.email}</span>
                      <span className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                        <span className="rounded border border-border px-1.5 py-0.5">
                          {e.size ?? "any size"}
                        </span>
                        {new Date(e.created_at).toLocaleDateString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {g.notified.length > 0 && (
                <details className="mt-3 border-t border-border/60 pt-2">
                  <summary className="cursor-pointer text-xs text-muted-foreground">
                    Notified ({g.notified.length})
                  </summary>
                  <ul className="mt-2 space-y-1">
                    {g.notified.map((e, i) => (
                      <li key={i} className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                        <span className="min-w-0 truncate">{e.email}</span>
                        <span className="shrink-0">
                          {e.size ?? "any"} · alerted{" "}
                          {new Date(e.notified_at).toLocaleDateString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
