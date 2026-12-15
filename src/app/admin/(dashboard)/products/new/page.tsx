import { getBrandModelSuggestions } from "@/lib/queries/admin";
import { AddProductForm } from "@/components/admin/add-product-form";
import { can, getMyProfile, requirePermission } from "@/lib/auth/profile";

export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  await requirePermission("manage_inventory");
  const [suggestions, profile] = await Promise.all([getBrandModelSuggestions(), getMyProfile()]);
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-3xl uppercase tracking-wide text-foreground">Add a pair</h1>
      <p className="mb-8 mt-1 text-sm text-muted-foreground">Photos, box label, size, price. Live in about a minute.</p>
      <AddProductForm suggestions={suggestions} seeCost={can(profile, "view_financials")} />
    </div>
  );
}
