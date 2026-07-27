import { getAdminDeals } from "@/lib/queries/admin";
import { requirePermission } from "@/lib/auth/profile";
import { DealManager } from "@/components/admin/deal-manager";

export const dynamic = "force-dynamic";

export default async function AdminDealsPage() {
  await requirePermission("manage_deals");
  const deals = await getAdminDeals();

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
          Deals
        </h1>
        <p className="text-sm text-muted-foreground">
          Post the daily quick-sale pairs. They show on the public deals page.
        </p>
      </div>
      <DealManager deals={deals} />
    </div>
  );
}
