import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizePhone } from "@/lib/customers/phone";
import { segmentsFor, type Segment } from "@/lib/customers/segments";
import { loadTasteData } from "@/lib/personalize/signals";
import { getCatalog } from "@/lib/queries/products";
import { rankForYou, hasSizeFor } from "@/lib/personalize/rank";
import { cleanSizeList } from "@/lib/sizes";
import type { ProductWithUnits } from "@/lib/domain/product";
import type { TasteProfile } from "@/lib/customers/affinity";

export interface RegisterCard {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  segments: Segment[];
  shoeSizes: string[];
  apparelSizes: string[];
  purchases: number;
  /** Only filled for staff who may see customer spend (manage_customers). */
  spend: number | null;
  lastPurchase: { title: string; size: string; at: string | null } | null;
  openHunts: { title: string; size: string | null }[];
  taste: Pick<TasteProfile, "summary" | "brands" | "priceBand">;
  /** In stock now in their sizes, best match first: "pull these". */
  pull: ProductWithUnits[];
}

/**
 * Counter lookup: who is this? Phone first (what people say at the register),
 * then exact email, then a name match. Service-role read, so callers MUST
 * check the staff permission first (the page does).
 */
export async function registerLookup(raw: string, opts: { showSpend: boolean }): Promise<RegisterCard[]> {
  const q = raw.trim().slice(0, 80);
  if (q.length < 3) return [];
  const admin = createSupabaseAdminClient();
  const cols = "id, created_at, full_name, phone, email, shoe_sizes, apparel_sizes";

  let rows: { id: string; created_at: string; full_name: string | null; phone: string | null; email: string | null; shoe_sizes: string[]; apparel_sizes: string[] }[] = [];
  const phone = normalizePhone(q);
  const digits = q.replace(/\D/g, "");
  if (phone) {
    rows = (await admin.from("customers").select(cols).eq("phone", phone).limit(5)).data ?? [];
  } else if (digits.length >= 4 && digits.length === q.replace(/[\s()+.-]/g, "").length) {
    // Last 4+ digits of a phone.
    rows = (await admin.from("customers").select(cols).like("phone", `%${digits}`).limit(8)).data ?? [];
  } else if (q.includes("@")) {
    rows = (await admin.from("customers").select(cols).eq("email", q.toLowerCase()).limit(5)).data ?? [];
  } else {
    const safe = q.replace(/[%_,()]/g, " ").trim();
    if (safe.length >= 3) {
      rows = (await admin.from("customers").select(cols).ilike("full_name", `%${safe}%`).limit(8)).data ?? [];
    }
  }
  if (!rows.length) return [];

  const catalog = await getCatalog();
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();

  return Promise.all(
    rows.map(async (c) => {
      const [soldRes, huntsRes, viewsRes, offersRes, data] = await Promise.all([
        admin
          .from("units")
          .select("product_id, size, asking_price, sold_at")
          .eq("buyer_id", c.id)
          .eq("status", "sold")
          .order("sold_at", { ascending: false })
          .limit(200),
        admin
          .from("waitlist_entries")
          .select("product_id, query, size")
          .eq("customer_id", c.id)
          .eq("status", "open")
          .limit(10),
        admin
          .from("customer_events")
          .select("id", { count: "exact", head: true })
          .eq("customer_id", c.id)
          .eq("type", "product_view")
          .gte("created_at", since30),
        c.email
          ? admin.from("inquiries").select("id", { count: "exact", head: true }).ilike("email", c.email).in("type", ["sell", "trade"])
          : Promise.resolve({ count: 0 }),
        loadTasteData({ customerId: c.id }, admin),
      ]);
      const sold = soldRes.data ?? [];
      const hunts = huntsRes.data ?? [];
      const pids = [...new Set([...sold.slice(0, 1).map((u) => u.product_id), ...hunts.map((h) => h.product_id).filter((x): x is string => !!x)])];
      const { data: prods } = pids.length
        ? await admin.from("products").select("id, brand, model, colorway").in("id", pids)
        : { data: [] as { id: string; brand: string; model: string; colorway: string | null }[] };
      const title = (id: string | null) => {
        const p = (prods ?? []).find((x) => x.id === id);
        return p ? `${p.brand} ${p.model}${p.colorway ? ` "${p.colorway}"` : ""}` : "Item";
      };
      const spend = sold.reduce((s, u) => s + Number(u.asking_price), 0);
      const dates = sold.map((u) => u.sold_at).filter((d): d is string => !!d).sort();
      const segments = segmentsFor({
        created_at: c.created_at,
        purchases: sold.length,
        spend,
        first_purchase_at: dates[0] ?? null,
        last_purchase_at: dates[dates.length - 1] ?? null,
        views_30d: viewsRes.count ?? 0,
        sell_offers: offersRes.count ?? 0,
        open_hunts: hunts.length,
      });
      const sizes = [...new Set([...cleanSizeList(c.shoe_sizes), ...cleanSizeList(c.apparel_sizes)])];
      const taste = data?.taste ?? null;
      const pull = sizes.length
        ? rankForYou(
            catalog.filter((p) => hasSizeFor(p, sizes)),
            { sizes, taste },
          ).slice(0, 6)
        : [];
      return {
        id: c.id,
        name: c.full_name,
        phone: c.phone,
        email: c.email,
        segments,
        shoeSizes: c.shoe_sizes,
        apparelSizes: c.apparel_sizes,
        purchases: sold.length,
        spend: opts.showSpend ? spend : null,
        lastPurchase: sold[0] ? { title: title(sold[0].product_id), size: sold[0].size, at: sold[0].sold_at } : null,
        openHunts: hunts.map((h) => ({ title: h.product_id ? title(h.product_id) : (h.query ?? "Anything"), size: h.size })),
        taste: {
          summary: taste?.summary ?? "Still learning their taste",
          brands: taste?.brands.slice(0, 4) ?? [],
          priceBand: taste?.priceBand ?? null,
        },
        pull,
      } satisfies RegisterCard;
    }),
  );
}
