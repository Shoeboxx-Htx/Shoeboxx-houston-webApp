import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { INQUIRY_PHOTOS_BUCKET, type TradeInStatus } from "@/lib/constants";
import type { TradeInRow } from "@/lib/types/database-commerce";

export interface AdminTradeIn extends TradeInRow {
  contact: { name: string | null; email: string | null; phone: string | null };
  askingPrice: number | null;
  message: string | null;
  photos: { path: string; url: string | null }[];
}

export interface WaitingOffer {
  id: string;
  createdAt: string;
  type: "sell" | "trade";
  name: string;
  item: string | null;
  askingPrice: number | null;
  photoCount: number;
}

const OPEN: TradeInStatus[] = ["draft", "offered", "accepted"];

/**
 * Admin trade-ins board. Call only after requirePermission("manage_credit")
 * (reads with the service role: photos are in a private bucket).
 */
export async function getTradeInBoard(): Promise<{ open: AdminTradeIn[]; recent: AdminTradeIn[]; waiting: WaitingOffer[] }> {
  const admin = createSupabaseAdminClient();
  const [{ data: openRows }, { data: recentRows }, { data: inquiries }] = await Promise.all([
    admin.from("trade_ins").select("*").in("status", OPEN).order("created_at", { ascending: false }).limit(200),
    admin
      .from("trade_ins")
      .select("*")
      .not("status", "in", `(${OPEN.join(",")})`)
      .order("updated_at", { ascending: false })
      .limit(40),
    admin
      .from("inquiries")
      .select("id, created_at, type, name, item, asking_price, photos, handled")
      .in("type", ["sell", "trade"])
      .eq("handled", false)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  const all = [...(openRows ?? []), ...(recentRows ?? [])];

  const inquiryIds = all.map((t) => t.inquiry_id).filter((x): x is string => !!x);
  const customerIds = all.map((t) => t.customer_id).filter((x): x is string => !!x);
  const [{ data: inqs }, { data: customers }] = await Promise.all([
    inquiryIds.length
      ? admin.from("inquiries").select("id, name, email, phone, asking_price, message, photos").in("id", inquiryIds)
      : Promise.resolve({ data: [] as { id: string; name: string; email: string; phone: string | null; asking_price: number | null; message: string | null; photos: string[] }[] }),
    customerIds.length
      ? admin.from("customers").select("id, full_name, email, phone").in("id", customerIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null; email: string | null; phone: string | null }[] }),
  ]);
  const inqById = new Map((inqs ?? []).map((i) => [i.id, i]));
  const custById = new Map((customers ?? []).map((c) => [c.id, c]));

  const paths = (openRows ?? []).flatMap((t) => (t.inquiry_id ? (inqById.get(t.inquiry_id)?.photos ?? []) : []));
  const urlByPath = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await admin.storage.from(INQUIRY_PHOTOS_BUCKET).createSignedUrls(paths, 3600);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urlByPath.set(s.path, s.signedUrl);
  }

  const view = (t: TradeInRow): AdminTradeIn => {
    const inq = t.inquiry_id ? inqById.get(t.inquiry_id) : undefined;
    const c = t.customer_id ? custById.get(t.customer_id) : undefined;
    return {
      ...t,
      contact: {
        name: inq?.name ?? c?.full_name ?? null,
        email: inq?.email ?? c?.email ?? null,
        phone: inq?.phone ?? c?.phone ?? null,
      },
      askingPrice: inq?.asking_price != null ? Number(inq.asking_price) : null,
      message: inq?.message ?? null,
      photos: (inq?.photos ?? []).map((path) => ({ path, url: urlByPath.get(path) ?? null })),
    };
  };

  const started = new Set(inquiryIds);
  const waiting: WaitingOffer[] = (inquiries ?? [])
    .filter((i) => !started.has(i.id))
    .map((i) => ({
      id: i.id,
      createdAt: i.created_at,
      type: i.type as "sell" | "trade",
      name: i.name,
      item: i.item,
      askingPrice: i.asking_price != null ? Number(i.asking_price) : null,
      photoCount: (i.photos ?? []).length,
    }));

  return { open: (openRows ?? []).map(view), recent: (recentRows ?? []).map(view), waiting };
}
