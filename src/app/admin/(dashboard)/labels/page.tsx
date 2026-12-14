import { requirePermission } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/env";
import { qrSvg } from "@/lib/qr";
import { getShopSettings } from "@/lib/shop-settings";
import { LabelSheet, type LabelData } from "@/components/admin/in-store/label-sheet";

export const dynamic = "force-dynamic";

/**
 * Printable QR labels. ?units=id,id (from a unit or product) or, by default,
 * every pair in stock. Each QR opens {site}/u/{unitId}.
 */
export default async function LabelsPage({
  searchParams,
}: {
  searchParams: Promise<{ units?: string; product?: string }>;
}) {
  await requirePermission("manage_inventory");
  const { units: unitParam, product } = await searchParams;
  const ids = (unitParam ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[0-9a-f-]{36}$/i.test(s))
    .slice(0, 300);

  const supabase = await createSupabaseServerClient();
  let q = supabase
    .from("units")
    .select("id, product_id, size, condition_grade, asking_price, label_code, location, created_at")
    .in("status", ["available", "reserved"])
    .order("created_at", { ascending: false })
    .limit(300);
  if (ids.length) q = q.in("id", ids);
  else if (product && /^[0-9a-f-]{36}$/i.test(product)) q = q.eq("product_id", product);
  const { data: units } = await q;

  const productIds = [...new Set((units ?? []).map((u) => u.product_id))];
  const { data: products } = productIds.length
    ? await supabase.from("products").select("id, brand, model, colorway, style_code").in("id", productIds)
    : { data: [] };
  const byId = new Map((products ?? []).map((p) => [p.id, p]));
  const site = getSiteUrl();
  const shop = await getShopSettings();

  const labels: LabelData[] = await Promise.all(
    (units ?? []).map(async (u) => {
      const p = byId.get(u.product_id);
      return {
        id: u.id,
        code: u.label_code,
        brand: p?.brand ?? "",
        model: p ? `${p.model}${p.colorway ? ` "${p.colorway}"` : ""}` : "",
        styleCode: p?.style_code ?? null,
        size: u.size,
        grade: u.condition_grade,
        price: Number(u.asking_price),
        location: u.location,
        svg: await qrSvg(`${site}/u/${u.id}`),
      };
    }),
  );

  return <LabelSheet labels={labels} shopName={shop.shortName} preselected={ids.length > 0} />;
}
