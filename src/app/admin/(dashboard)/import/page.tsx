import { BulkImport } from "@/components/admin/bulk-import";
import { requirePermission } from "@/lib/auth/profile";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  await requirePermission("manage_inventory");
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
        Bulk import
      </h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">
        Move your Google Docs inventory in at once. Rows group into products by
        brand + name. Everything lands as a draft — add photos and go live from
        the catalog.
      </p>
      <BulkImport />
    </div>
  );
}
