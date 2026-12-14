import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildCountReport, type CountReport, type CountUnit } from "@/lib/rfid/count-report";
import type { RfidCountRow, UnitStatus } from "@/lib/types/database";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

const MAX = 20000;

/** product id -> "Brand Model "Colorway"" for the given ids. */
async function titles(supabase: Client, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 500) {
    const { data } = await supabase
      .from("products")
      .select("id, brand, model, colorway")
      .in("id", unique.slice(i, i + 500));
    for (const p of data ?? []) out.set(p.id, `${p.brand} ${p.model}${p.colorway ? ` "${p.colorway}"` : ""}`);
  }
  return out;
}

type UnitLite = { id: string; product_id: string; size: string; status: UnitStatus; asking_price: number };

async function unitsByIds(supabase: Client, ids: string[]): Promise<UnitLite[]> {
  const out: UnitLite[] = [];
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 500) {
    const { data } = await supabase
      .from("units")
      .select("id, product_id, size, status, asking_price")
      .in("id", unique.slice(i, i + 500));
    out.push(...(data ?? []));
  }
  return out;
}

/** GTIN-14 -> product, learned from tags already linked to pairs. */
export async function gtinProductMap(supabase: Client, gtins?: string[]): Promise<Map<string, string>> {
  let q = supabase.from("rfid_tags").select("gtin, unit_id").not("gtin", "is", null).not("unit_id", "is", null).limit(MAX);
  if (gtins?.length) q = q.in("gtin", gtins.slice(0, 500));
  const { data } = await q;
  const rows = (data ?? []).filter((r): r is { gtin: string; unit_id: string } => !!r.gtin && !!r.unit_id);
  const units = await unitsByIds(supabase, rows.map((r) => r.unit_id));
  const productOf = new Map(units.map((u) => [u.id, u.product_id]));
  const map = new Map<string, string>();
  for (const r of rows) {
    const p = productOf.get(r.unit_id);
    if (p) map.set(r.gtin, p);
  }
  return map;
}

export interface CountReportView {
  count: RfidCountRow;
  report: CountReport;
  titles: Record<string, string>;
  /** [epc, unitId] for active tags on in-stock pairs (live progress). */
  expectedTags: [string, string][];
  seenEpcs: string[];
}

export async function getCountReport(countId: string): Promise<CountReportView | null> {
  const supabase = await createSupabaseServerClient();
  const { data: count } = await supabase.from("rfid_counts").select("*").eq("id", countId).maybeSingle();
  if (!count) return null;

  const [readsRes, expectedRes, tagsRes] = await Promise.all([
    supabase.from("rfid_count_reads").select("epc, reads").eq("count_id", countId).limit(MAX),
    supabase
      .from("units")
      .select("id, product_id, size, status, asking_price")
      .in("status", ["available", "reserved"])
      .limit(MAX),
    supabase.from("rfid_tags").select("epc, unit_id, status, last_seen_at").limit(MAX),
  ]);
  const reads = readsRes.data ?? [];
  const expected = expectedRes.data ?? [];
  const tags = tagsRes.data ?? [];

  const expectedIds = new Set(expected.map((u) => u.id));
  const seen = new Set(reads.map((r) => r.epc));
  const otherIds = tags.filter((t) => t.unit_id && seen.has(t.epc) && !expectedIds.has(t.unit_id)).map((t) => t.unit_id!);
  const others = await unitsByIds(supabase, otherIds);
  const names = await titles(supabase, [...expected, ...others].map((u) => u.product_id));

  const toCount = (u: UnitLite): CountUnit => ({
    id: u.id,
    product_id: u.product_id,
    size: u.size,
    status: u.status,
    title: names.get(u.product_id) ?? "Item",
    asking_price: Number(u.asking_price),
  });

  const gtinProducts = await gtinProductMap(supabase);
  const report = buildCountReport({
    expectedUnits: expected.map(toCount),
    otherUnits: others.map(toCount),
    tags,
    reads,
    gtinProducts,
  });
  const likely = report.unknown.map((u) => u.likelyProductId).filter((x): x is string => !!x);
  const likelyNames = likely.length ? await titles(supabase, likely) : new Map<string, string>();
  const expectedTags = tags
    .filter((t) => t.status === "active" && t.unit_id && expectedIds.has(t.unit_id))
    .map((t): [string, string] => [t.epc, t.unit_id!]);
  return {
    count,
    report,
    titles: Object.fromEntries([...names, ...likelyNames]),
    expectedTags,
    seenEpcs: reads.map((r) => r.epc),
  };
}

export async function listCounts(limit = 30): Promise<RfidCountRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("rfid_counts").select("*").order("created_at", { ascending: false }).limit(limit);
  return data ?? [];
}

export interface RfidOverview {
  tags: number;
  taggedUnits: number;
  stockUnits: number;
}

export async function getRfidOverview(): Promise<RfidOverview> {
  const supabase = await createSupabaseServerClient();
  const [tagsRes, linkedRes, stockRes] = await Promise.all([
    supabase.from("rfid_tags").select("id", { count: "exact", head: true }).eq("status", "active"),
    supabase.from("rfid_tags").select("unit_id").eq("status", "active").not("unit_id", "is", null).limit(MAX),
    supabase.from("units").select("id").in("status", ["available", "reserved"]).limit(MAX),
  ]);
  const stock = new Set((stockRes.data ?? []).map((u) => u.id));
  const tagged = new Set((linkedRes.data ?? []).map((t) => t.unit_id).filter((id): id is string => !!id && stock.has(id)));
  return { tags: tagsRes.count ?? 0, taggedUnits: tagged.size, stockUnits: stock.size };
}
