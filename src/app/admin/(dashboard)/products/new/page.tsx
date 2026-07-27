import { getBrandModelSuggestions } from "@/lib/queries/admin";
import { AddProductForm } from "@/components/admin/add-product-form";
import { requirePermission } from "@/lib/auth/profile";

export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  await requirePermission("manage_inventory");
  const suggestions = await getBrandModelSuggestions();
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
        Add product
      </h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">
        Snap the photos, drop the details, add your pairs. Under a minute.
      </p>
      <AddProductForm suggestions={suggestions} />
    </div>
  );
}
