import { can, getMyProfile, requirePermission } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { claudeConfigured, pricingModel } from "@/lib/pricing/claude";
import { MarkdownList, RunReviewButton } from "@/components/admin/pricing/markdown-review";
import type { MarkdownItem } from "@/lib/pricing/engine";

export const dynamic = "force-dynamic";

/**
 * Pricing: the weekly stale-inventory review (markdown schedules), plus a
 * log of recent suggestions. Listing suggestions live on each product's
 * unit editor and the Add form; the trade-in calculator on Trade-ins.
 */
export default async function PricingPage() {
  await requirePermission("view_financials");
  const supabase = await createSupabaseServerClient();
  const [{ data: review }, { data: recent }, me] = await Promise.all([
    supabase.from("markdown_reviews").select("*").order("week_of", { ascending: false }).limit(1).maybeSingle(),
    supabase
      .from("pricing_suggestions")
      .select("id, created_at, kind, output, model, applied")
      .order("created_at", { ascending: false })
      .limit(30),
    getMyProfile(),
  ]);
  const items = (review?.items ?? []) as unknown as MarkdownItem[];
  const ai = claudeConfigured();

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Pricing</h1>
          <p className="text-sm text-muted-foreground">
            Suggestions use your own sales first, then Hunt List / swipe demand, then your market comps.{" "}
            {ai ? `AI: ${pricingModel()}.` : "AI is off (no ANTHROPIC_API_KEY) — the built-in formula answers."}
          </p>
        </div>
        <RunReviewButton />
      </div>

      <section className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-medium text-foreground">
            Stale inventory{review ? ` · week of ${review.week_of}` : ""}
          </h2>
          {review && (
            <span className="text-xs text-muted-foreground">
              {new Date(review.created_at).toLocaleString()} · {review.model === "rules" ? "formula" : review.model}
            </span>
          )}
        </div>
        {!review ? (
          <p className="mt-2 text-sm text-muted-foreground">
            No review yet. It runs every Monday morning, or tap &ldquo;Run review now&rdquo;.
          </p>
        ) : (
          <>
            {review.summary && <p className="mt-2 text-sm text-foreground">{review.summary}</p>}
            {items.length > 0 && <MarkdownList items={items} canEdit={can(me, "manage_inventory")} />}
          </>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className="mb-2 text-sm font-medium text-foreground">Recent suggestions</h2>
        {(recent ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">None yet — use &ldquo;Suggest price&rdquo; on a pair.</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {(recent ?? []).map((r) => {
              const o = (r.output ?? {}) as { suggested?: number; reason?: string; maxCash?: number; explanation?: string; brand?: string | null; model?: string | null };
              const text =
                r.kind === "listing"
                  ? `$${o.suggested ?? "?"} — ${o.reason ?? ""}`
                  : r.kind === "trade_in"
                    ? `max $${o.maxCash ?? "?"} — ${o.explanation ?? ""}`
                    : r.kind === "label"
                      ? `${o.brand ?? ""} ${o.model ?? ""}`.trim() || "label read"
                      : "";
              return (
                <li key={r.id} className="flex items-start justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="text-xs uppercase tracking-wide text-muted-foreground">{r.kind.replace("_", "-")} · </span>
                    <span className="text-foreground">{text}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {r.applied ? "applied · " : ""}
                    {new Date(r.created_at).toLocaleDateString()}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
