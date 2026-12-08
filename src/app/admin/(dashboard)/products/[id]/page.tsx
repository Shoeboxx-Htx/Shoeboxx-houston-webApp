import { notFound } from "next/navigation";
import { getAdminProduct } from "@/lib/queries/admin";
import { ProductManager } from "@/components/admin/product-manager";
import { can, getMyProfile } from "@/lib/auth/profile";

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
  const [data, profile] = await Promise.all([getAdminProduct(id), getMyProfile()]);
  if (!data) notFound();

  const perms = {
    edit: can(profile, "manage_inventory"),
    markSold: can(profile, "mark_sold"),
    seeCost: can(profile, "view_financials"),
  };
  const units = perms.seeCost
    ? data.units
    : data.units.map((u) => ({ ...u, cost_basis: null, sold_price: null }));

  return <ProductManager product={data.product} units={units} perms={perms} />;
}
