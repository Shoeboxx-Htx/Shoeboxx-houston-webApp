import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveImageUrl } from "@/lib/images";
import type { UnitHoldRow } from "@/lib/types/database";

export interface AdminUnitView {
  unit: {
    id: string;
    size: string;
    condition_grade: string;
    condition_notes: string | null;
    asking_price: number;
    status: string;
    label_code: string;
    location: string | null;
    sale_channel: string | null;
    sold_at: string | null;
    reserved_until: string | null;
    photo: string | null;
  };
  product: { id: string; title: string; slug: string; status: string; style_code: string | null; image: string | null };
  hold: Pick<
    UnitHoldRow,
    "id" | "deposit" | "price_at_hold" | "customer_name" | "customer_email" | "customer_phone" | "pickup_at" | "expires_at" | "staff_note"
  > | null;
  gtins: { gtin: string; size: string | null }[];
}

/** One pair for the staff unit screen (RLS: staff). Never reads cost/sold price. */
export async function getAdminUnit(unitId: string): Promise<AdminUnitView | null> {
  const supabase = await createSupabaseServerClient();
  const { data: u } = await supabase
    .from("units")
    .select(
      "id, product_id, size, condition_grade, condition_notes, asking_price, status, label_code, location, sale_channel, sold_at, reserved_until, hold_id, unit_photos",
    )
    .eq("id", unitId)
    .maybeSingle();
  if (!u) return null;

  const [{ data: p }, { data: hold }, { data: gtins }] = await Promise.all([
    supabase
      .from("products")
      .select("id, brand, model, colorway, slug, status, style_code, hero_images")
      .eq("id", u.product_id)
      .maybeSingle(),
    u.hold_id && u.status === "reserved"
      ? supabase
          .from("unit_holds")
          .select("id, deposit, price_at_hold, customer_name, customer_email, customer_phone, pickup_at, expires_at, staff_note")
          .eq("unit_id", u.id)
          .eq("hold_id", u.hold_id)
          .eq("status", "active")
          .gt("expires_at", new Date().toISOString())
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("product_gtins").select("gtin, size").eq("product_id", u.product_id).order("size"),
  ]);
  if (!p) return null;

  return {
    unit: {
      id: u.id,
      size: u.size,
      condition_grade: u.condition_grade,
      condition_notes: u.condition_notes,
      asking_price: Number(u.asking_price),
      status: u.status,
      label_code: u.label_code,
      location: u.location,
      sale_channel: u.sale_channel,
      sold_at: u.sold_at,
      reserved_until: u.reserved_until,
      photo: resolveImageUrl(u.unit_photos?.[0] ?? p.hero_images?.[0]),
    },
    product: {
      id: p.id,
      title: p.colorway ? `${p.brand} ${p.model} "${p.colorway}"` : `${p.brand} ${p.model}`,
      slug: p.slug,
      status: p.status,
      style_code: p.style_code,
      image: resolveImageUrl(p.hero_images?.[0]),
    },
    hold: hold
      ? {
          ...hold,
          deposit: Number(hold.deposit),
          price_at_hold: Number(hold.price_at_hold),
        }
      : null,
    gtins: gtins ?? [],
  };
}
