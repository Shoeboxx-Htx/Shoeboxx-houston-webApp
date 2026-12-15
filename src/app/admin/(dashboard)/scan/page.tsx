import { createSupabaseServerClient } from "@/lib/supabase/server";
import { can, requireInventoryView } from "@/lib/auth/profile";
import { ScanWorkspace } from "@/components/admin/scan/scan-workspace";

export const dynamic = "force-dynamic";

export default async function ScanPage() {
  const profile = await requireInventoryView();
  const supabase = await createSupabaseServerClient();
  // For linking an unknown box barcode to a product (manage_inventory).
  const canLink = can(profile, "manage_inventory");
  const { data: products } = canLink
    ? await supabase.from("products").select("id, brand, model, colorway").neq("status", "archived").order("brand").limit(2000)
    : { data: [] };

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Scan</h1>
        <p className="text-sm text-muted-foreground">
          Scan a pair&rsquo;s QR label to sell, hold, reprice or move it. Scan a box barcode to find the
          pairs, or a customer&rsquo;s pickup pass to hand over their order.
        </p>
      </div>
      <ScanWorkspace
        products={(products ?? []).map((p) => ({
          id: p.id,
          title: p.colorway ? `${p.brand} ${p.model} "${p.colorway}"` : `${p.brand} ${p.model}`,
        }))}
        canLink={canLink}
      />
    </div>
  );
}
