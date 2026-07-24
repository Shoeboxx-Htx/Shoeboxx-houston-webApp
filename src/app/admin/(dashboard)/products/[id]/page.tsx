import { notFound } from "next/navigation";
import { getAdminProduct } from "@/lib/queries/admin";
import { ProductManager } from "@/components/admin/product-manager";

export const dynamic = "force-dynamic";

export default async function AdminProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await getAdminProduct(id);
  if (!data) notFound();

  return <ProductManager product={data.product} units={data.units} />;
}
