import { notFound } from "next/navigation";
import { getAdminProduct } from "@/lib/queries/admin";
import { ProductManager } from "@/components/admin/product-manager";
import { can, requireInventoryView } from "@/lib/auth/profile";
import { TasteTagsEditor } from "@/components/admin/taste-tags-editor";
import { styleAttributes, TASTE_SUGGESTIONS } from "@/lib/taste/attributes";

export const dynamic = "force-dynamic";

/**
 * Any staff member can open a product (e.g. counter staff marking a pair
 * sold), but each control is gated by their permissions — and private cost /
 * sold prices are stripped here, server-side, unless they may view financials.
 * The server actions enforce the same permissions independently.
 */
export default async function AdminProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [data, profile] = await Promise.all([getAdminProduct(id), requireInventoryView()]);
  if (!data) notFound();

  const perms = {
    edit: can(profile, "manage_inventory"),
    markSold: can(profile, "mark_sold"),
    seeCost: can(profile, "view_financials"),
  };
  const units = perms.seeCost
    ? data.units
    : data.units.map((u) => ({ ...u, cost_basis: null, sold_price: null }));

  const p = data.product;
  return (
    <>
      <ProductManager product={p} units={units} perms={perms} />
      <div className="mx-auto mt-6 max-w-3xl">
        <TasteTagsEditor
          key={`${p.id}:${p.taste_source ?? "auto"}`}
          productId={p.id}
          initial={styleAttributes(p)}
          releaseYear={p.release_year ?? null}
          savedByStaff={p.taste_source === "staff"}
          suggestions={TASTE_SUGGESTIONS}
          readOnly={!perms.edit}
        />
      </div>
    </>
  );
}
