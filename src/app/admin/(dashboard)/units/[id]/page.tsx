import { notFound } from "next/navigation";
import { can, requireInventoryView } from "@/lib/auth/profile";
import { getAdminUnit } from "@/lib/queries/in-store";
import { getShopSettings } from "@/lib/shop-settings";
import { UnitActions } from "@/components/admin/in-store/unit-actions";

export const dynamic = "force-dynamic";

export default async function AdminUnitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [view, profile, shop] = await Promise.all([getAdminUnit(id), requireInventoryView(), getShopSettings()]);
  if (!view) notFound();

  return (
    <div className="mx-auto max-w-xl">
      <UnitActions
        view={view}
        taxRate={shop.salesTaxRate}
        perms={{
          sell: can(profile, "mark_sold"),
          inventory: can(profile, "manage_inventory"),
        }}
      />
    </div>
  );
}
