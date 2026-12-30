import { requirePermission } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCatalog } from "@/lib/queries/products";
import { normalizeHomeLayout } from "@/lib/home-layout";
import { fromPrice } from "@/lib/domain/product";
import { resolveImageUrl } from "@/lib/images";
import { CATEGORY_LABELS } from "@/lib/constants";
import { HomeEditor, type PickerProduct } from "@/components/admin/home/home-editor";
import { pairName } from "@/lib/product-name";

export const dynamic = "force-dynamic";

/**
 * Home page editor: the big photo and headline at the top, which rows show
 * and in what order, your own rows of hand-picked pairs, staff picks, and how
 * personal the page may get.
 */
export default async function HomePageEditor() {
  await requirePermission("manage_marketing");

  // Read the saved layout fresh (not the storefront's cached copy).
  const supabase = await createSupabaseServerClient();
  const [{ data, error }, catalog] = await Promise.all([
    supabase.from("storefront_home").select("layout").eq("id", 1).maybeSingle(),
    getCatalog(),
  ]);
  const layout = normalizeHomeLayout(data?.layout);

  const products: PickerProduct[] = catalog
    .map((p) => ({
      id: p.id,
      label: [pairName(p), p.colorway].filter(Boolean).join(" "),
      brand: p.brand,
      category: CATEGORY_LABELS[p.category],
      image: resolveImageUrl(p.hero_images?.[0]),
      price: fromPrice(p),
      featured: p.featured,
      createdAt: p.created_at,
    }))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-24">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Home page</h1>
        <p className="text-sm text-muted-foreground">
          Choose what shoppers see first on the home page. Changes go live when you tap Save.
        </p>
      </div>
      {error && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700">
          The home page table isn&rsquo;t set up yet (run migration 0062). You can look around, but saving won&rsquo;t
          work until it&rsquo;s run.
        </p>
      )}
      <HomeEditor initial={layout} products={products} />
    </div>
  );
}
