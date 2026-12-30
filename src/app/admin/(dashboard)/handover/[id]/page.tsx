import { notFound } from "next/navigation";
import Link from "next/link";
import { requirePermission } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveImageUrl } from "@/lib/images";
import { HandoverForm } from "@/components/admin/orders/handover-form";
import { pairTitle } from "@/lib/product-name";
import { getShopSettings } from "@/lib/shop-settings";
import { shopTime } from "@/lib/shop-time";

export const dynamic = "force-dynamic";

/** Opened by scanning a customer's pickup pass: who, what, and the ID check. */
export default async function HandoverPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("manage_orders");
  const { id } = await params;
  const { timezone: tz } = await getShopSettings();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createSupabaseServerClient();
  const { data: o } = await supabase
    .from("orders")
    .select(
      "id, created_at, customer_name, customer_email, customer_phone, billing_address, payment_status, fulfillment_method, fulfillment_status, picked_up_at, pickup_id_name, amount, item_snapshot, units!orders_unit_fk(size, condition_grade, unit_photos, products(brand, model, colorway, hero_images))",
    )
    .eq("id", id)
    .maybeSingle();
  if (!o) notFound();

  const unit = (o as { units?: unknown }).units as
    | {
        size: string;
        condition_grade: string;
        unit_photos: string[];
        products?: { brand: string; model: string; colorway: string | null; hero_images: string[] };
      }
    | null;
  const p = unit?.products;
  const photos = [...(unit?.unit_photos ?? []), ...(p?.hero_images ?? [])]
    .map((x) => resolveImageUrl(x))
    .filter((x): x is string => !!x)
    .slice(0, 4);
  const billing = o.billing_address as { name?: string } | null;
  const cardholder = billing?.name ?? o.customer_name;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Link href="/admin/orders" className="text-sm text-muted-foreground hover:text-foreground">
        ← Orders
      </Link>
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide">Pickup handover</h1>
        <p className="text-sm text-muted-foreground">Order #{o.id.slice(0, 8).toUpperCase()}</p>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {photos.map((src) => (
          // eslint-disable-next-line @next/next/no-img-element -- storage URLs
          <img key={src} src={src} alt="" className="aspect-square w-full rounded-lg border border-border object-cover" />
        ))}
      </div>
      <div className="rounded-xl border border-border p-4 text-sm">
        <p className="font-medium">
          {p ? pairTitle(p) : "Item"}
          {unit ? ` · size ${unit.size} · ${unit.condition_grade}` : ""}
        </p>
        <p className="mt-2">
          Customer: <b>{o.customer_name ?? "—"}</b>
        </p>
        <p>
          Name on the card: <b>{cardholder ?? "—"}</b>
        </p>
        {o.customer_phone && <p className="text-muted-foreground">{o.customer_phone}</p>}
      </div>
      {o.fulfillment_method !== "pickup" ? (
        <p className="text-sm text-muted-foreground">This isn&rsquo;t a pickup order.</p>
      ) : o.payment_status !== "paid" ? (
        <p className="text-sm text-red-600">This order isn&rsquo;t paid (refunded or pending). Don&rsquo;t hand it over.</p>
      ) : o.fulfillment_status === "picked_up" ? (
        <p className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-700">
          Already handed over {o.picked_up_at ? shopTime(o.picked_up_at, tz, "dateTime") : ""} (ID: {o.pickup_id_name}).
        </p>
      ) : (
        <HandoverForm orderId={o.id} cardholder={cardholder ?? null} />
      )}
    </div>
  );
}
