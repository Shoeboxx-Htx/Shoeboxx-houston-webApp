import { redirect } from "next/navigation";
import { getMyProfile, isStaff } from "@/lib/auth/profile";
import { createSupabasePublicClient } from "@/lib/supabase/public";

export const dynamic = "force-dynamic";

/**
 * Target of every unit's QR label ({site}/u/{unitId}). Signed-in staff get the
 * unit's admin actions (Sell, Hold, Price, Move); everyone else gets the
 * public product page (which shows a Sold page once it's gone).
 */
export default async function UnitLinkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/shop");

  if (isStaff(await getMyProfile())) redirect(`/admin/units/${id}`);

  const supabase = createSupabasePublicClient();
  const { data: unit } = await supabase.from("units_public").select("product_id").eq("id", id).maybeSingle();
  if (unit) {
    const { data: product } = await supabase.from("products_public").select("slug").eq("id", unit.product_id).maybeSingle();
    if (product) redirect(`/product/${product.slug}`);
  }
  redirect("/shop");
}
