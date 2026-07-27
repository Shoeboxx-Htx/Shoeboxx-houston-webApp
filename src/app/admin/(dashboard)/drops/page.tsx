import { getAdminReleases, getReleasePreorders } from "@/lib/queries/admin";
import { requirePermission } from "@/lib/auth/profile";
import { ReleaseManager, type ReleaseWithPreorders } from "@/components/admin/release-manager";

export const dynamic = "force-dynamic";

export default async function AdminDropsPage() {
  await requirePermission("manage_preorders");
  const releases = await getAdminReleases();
  const withPreorders: ReleaseWithPreorders[] = await Promise.all(
    releases.map(async (r) => ({
      ...r,
      preorders: r.preorderCount > 0 ? await getReleasePreorders(r.id) : [],
    })),
  );

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
          Drops &amp; pre-orders
        </h1>
        <p className="text-sm text-muted-foreground">
          Create an upcoming drop; customers pay in full and pick up in store.
        </p>
      </div>
      <ReleaseManager releases={withPreorders} />
    </div>
  );
}
