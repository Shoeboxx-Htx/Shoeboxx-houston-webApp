import Link from "next/link";
import { Plus } from "lucide-react";
import { getAdminCatalog, type AdminProductSummary } from "@/lib/queries/admin";
import { AdminCatalogToolbar } from "@/components/admin/admin-catalog-toolbar";
import { AdminProductCard } from "@/components/admin/admin-product-card";

export const dynamic = "force-dynamic";

function matchesFilter(p: AdminProductSummary, filter: string): boolean {
  switch (filter) {
    case "live":
      return p.status === "live" && p.counts.available > 0;
    case "draft":
      return p.status === "draft";
    case "soldout":
      return p.status === "live" && p.counts.available === 0;
    case "archived":
      return p.status === "archived";
    default:
      return true;
  }
}

function matchesQuery(p: AdminProductSummary, q: string): boolean {
  if (!q) return true;
  const hay = `${p.brand} ${p.model} ${p.colorway ?? ""} ${p.slug}`.toLowerCase();
  return hay.includes(q.toLowerCase());
}

export default async function AdminCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; q?: string }>;
}) {
  const { filter = "all", q = "" } = await searchParams;
  const all = await getAdminCatalog();

  const counts: Record<string, number> = {
    all: all.length,
    live: all.filter((p) => matchesFilter(p, "live")).length,
    draft: all.filter((p) => matchesFilter(p, "draft")).length,
    soldout: all.filter((p) => matchesFilter(p, "soldout")).length,
    archived: all.filter((p) => matchesFilter(p, "archived")).length,
  };

  const products = all
    .filter((p) => matchesFilter(p, filter))
    .filter((p) => matchesQuery(p, q));

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
            Catalog
          </h1>
          <p className="text-sm text-muted-foreground">
            {counts.all} products · tap a card to manage
          </p>
        </div>
        <Link
          href="/admin/products/new"
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          <Plus className="size-4" />
          <span className="hidden sm:inline">Add product</span>
        </Link>
      </div>

      <AdminCatalogToolbar counts={counts} />

      {products.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {products.map((p) => (
            <AdminProductCard key={p.id} product={p} />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border py-20 text-center">
          <p className="font-medium text-foreground">No products match</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Try a different filter or add your first product.
          </p>
        </div>
      )}
    </div>
  );
}
