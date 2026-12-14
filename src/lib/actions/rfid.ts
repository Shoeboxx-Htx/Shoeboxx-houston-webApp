"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireStaffPermission } from "@/lib/admin-guard";
import { classifyCode, cleanEpc, decodeEpc, encodeOurEpc, toGtin14, DEFAULT_GID_MANAGER, type DecodedEpc } from "@/lib/rfid/epc";
import { gtinProductMap } from "@/lib/rfid/queries";
import { buildCountReport } from "@/lib/rfid/count-report";
import type { UnitStatus } from "@/lib/types/database";

export interface UnitHit {
  unitId: string;
  productId: string;
  title: string;
  size: string;
  grade: string;
  status: UnitStatus;
  askingPrice: number;
  tags: number;
}

export interface LookupResult {
  ok: boolean;
  message?: string;
  kind?: "epc" | "gtin" | "text";
  decoded?: DecodedEpc;
  /** The pair this tag is on. */
  unit?: UnitHit;
  /** Unlinked tag / barcode: pairs that probably match (same GTIN or search). */
  suggestions?: UnitHit[];
}

const uuid = z.string().uuid();
const epcSchema = z.string().trim().min(8).max(80).transform((s, ctx) => {
  const e = cleanEpc(s);
  if (!e) {
    ctx.addIssue({ code: "custom", message: "That doesn't look like a tag (EPC hex)." });
    return z.NEVER;
  }
  return e;
});

function gidManager(): number {
  const n = Number(process.env.RFID_GID_MANAGER);
  return Number.isInteger(n) && n > 0 && n < 2 ** 28 ? n : DEFAULT_GID_MANAGER;
}

type Client = Awaited<ReturnType<typeof requireAdmin>>;

async function hits(supabase: Client, unitIds: string[]): Promise<UnitHit[]> {
  if (!unitIds.length) return [];
  const { data: units } = await supabase
    .from("units")
    .select("id, product_id, size, condition_grade, status, asking_price")
    .in("id", unitIds.slice(0, 200));
  const pids = [...new Set((units ?? []).map((u) => u.product_id))];
  const [{ data: products }, { data: tags }] = await Promise.all([
    pids.length
      ? supabase.from("products").select("id, brand, model, colorway").in("id", pids)
      : Promise.resolve({ data: [] as { id: string; brand: string; model: string; colorway: string | null }[] }),
    supabase.from("rfid_tags").select("unit_id").eq("status", "active").in("unit_id", unitIds.slice(0, 200)),
  ]);
  const byId = new Map((products ?? []).map((p) => [p.id, p]));
  const tagCount = new Map<string, number>();
  for (const t of tags ?? []) if (t.unit_id) tagCount.set(t.unit_id, (tagCount.get(t.unit_id) ?? 0) + 1);
  return (units ?? []).map((u) => {
    const p = byId.get(u.product_id);
    return {
      unitId: u.id,
      productId: u.product_id,
      title: p ? `${p.brand} ${p.model}${p.colorway ? ` "${p.colorway}"` : ""}` : "Item",
      size: u.size,
      grade: u.condition_grade,
      status: u.status,
      askingPrice: Number(u.asking_price),
      tags: tagCount.get(u.id) ?? 0,
    };
  });
}

/** In-stock pairs of a product, untagged first (receiving). */
async function stockOf(supabase: Client, productId: string, size?: string | null): Promise<UnitHit[]> {
  let q = supabase.from("units").select("id").eq("product_id", productId).in("status", ["available", "reserved"]).limit(50);
  if (size) q = q.eq("size", size);
  const { data } = await q;
  const list = await hits(supabase, (data ?? []).map((u) => u.id));
  return list.sort((a, b) => a.tags - b.tags);
}

/**
 * What is this? Works for a tag EPC, a UPC/EAN off the box, or text (search).
 * Any staff member can look up.
 */
export async function lookupCodeAction(raw: string): Promise<LookupResult> {
  const parsed = z.string().trim().min(1).max(120).safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Scan or type something." };
  const supabase = await requireAdmin();
  const code = parsed.data;
  const kind = classifyCode(code);

  if (kind === "epc") {
    const epc = cleanEpc(code)!;
    const decoded = decodeEpc(epc);
    const { data: tag } = await supabase.from("rfid_tags").select("unit_id, status").eq("epc", epc).maybeSingle();
    if (tag?.unit_id && tag.status === "active") {
      const [unit] = await hits(supabase, [tag.unit_id]);
      if (unit) return { ok: true, kind, decoded, unit };
    }
    let suggestions: UnitHit[] = [];
    if (decoded.gtin) {
      const map = await gtinProductMap(supabase, [decoded.gtin]);
      const pid = map.get(decoded.gtin);
      if (pid) suggestions = await stockOf(supabase, pid);
    }
    return { ok: true, kind, decoded, suggestions };
  }

  if (kind === "gtin") {
    const gtin = toGtin14(code)!;
    const map = await gtinProductMap(supabase, [gtin]);
    const pid = map.get(gtin);
    return {
      ok: true,
      kind,
      decoded: { epc: "", scheme: null, gtin, serial: null, uri: null },
      suggestions: pid ? await stockOf(supabase, pid) : [],
      message: pid ? undefined : "We haven't linked this barcode to a product yet. Search for the pair below.",
    };
  }

  return { ok: true, kind, suggestions: await searchUnits(supabase, code) };
}

async function searchUnits(supabase: Client, q: string): Promise<UnitHit[]> {
  const words = q.replace(/[%_,()"]/g, " ").split(/\s+/).filter((w) => w.length >= 2).slice(0, 4);
  if (!words.length) return [];
  let pq = supabase.from("products").select("id").limit(30);
  for (const w of words) pq = pq.or(`brand.ilike.%${w}%,model.ilike.%${w}%,colorway.ilike.%${w}%,style_code.ilike.%${w}%`);
  const { data: products } = await pq;
  const ids = (products ?? []).map((p) => p.id);
  if (!ids.length) return [];
  const { data: units } = await supabase
    .from("units")
    .select("id")
    .in("product_id", ids)
    .in("status", ["available", "reserved"])
    .limit(60);
  return (await hits(supabase, (units ?? []).map((u) => u.id))).sort((a, b) => a.tags - b.tags);
}

export async function searchUnitsAction(q: string): Promise<UnitHit[]> {
  const parsed = z.string().trim().min(2).max(80).safeParse(q);
  if (!parsed.success) return [];
  const supabase = await requireAdmin();
  return searchUnits(supabase, parsed.data);
}

const linkSchema = z.object({ epc: epcSchema, unitId: uuid, move: z.boolean().default(false) });

/**
 * Put a tag on a pair (receiving). A pair can carry several tags. A tag that
 * is already on another in-stock pair is only moved when `move` is set.
 */
export async function linkTagAction(input: { epc: string; unitId: string; move?: boolean }): Promise<{ ok: boolean; message: string; needsMove?: boolean }> {
  const parsed = linkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid tag." };
  const supabase = await requireStaffPermission("manage_inventory");
  const { epc, unitId, move } = parsed.data;

  const { data: existing } = await supabase.from("rfid_tags").select("id, unit_id, status").eq("epc", epc).maybeSingle();
  if (existing?.unit_id && existing.unit_id !== unitId && existing.status === "active" && !move) {
    const { data: other } = await supabase.from("units").select("status").eq("id", existing.unit_id).maybeSingle();
    if (other && (other.status === "available" || other.status === "reserved")) {
      return { ok: false, needsMove: true, message: "This tag is on another pair that's still in stock. Move it here?" };
    }
  }
  const d = decodeEpc(epc);
  const row = {
    epc,
    unit_id: unitId,
    kind: (d.scheme === "GID-96" ? "ours" : "brand") as "ours" | "brand",
    scheme: d.scheme,
    gtin: d.gtin,
    serial: d.serial,
    status: "active" as const,
    linked_at: new Date().toISOString(),
  };
  const { error } = existing
    ? await supabase.from("rfid_tags").update(row).eq("id", existing.id)
    : await supabase.from("rfid_tags").insert(row);
  if (error) return { ok: false, message: "Could not save the tag. Try again." };
  revalidatePath("/admin/rfid");
  return { ok: true, message: d.gtin ? `Tag linked (GTIN ${d.gtin.replace(/^0+/, "")}).` : "Tag linked." };
}

/** Take a tag off its pair (damaged, removed, re-used). */
export async function retireTagAction(epcRaw: string): Promise<{ ok: boolean; message: string }> {
  const parsed = epcSchema.safeParse(epcRaw);
  if (!parsed.success) return { ok: false, message: "Invalid tag." };
  const supabase = await requireStaffPermission("manage_inventory");
  const { error } = await supabase
    .from("rfid_tags")
    .update({ status: "retired", unit_id: null })
    .eq("epc", parsed.data);
  if (error) return { ok: false, message: "Could not update the tag." };
  revalidatePath("/admin/rfid");
  return { ok: true, message: "Tag removed from the pair." };
}

/**
 * A new EPC for one of our own labels, linked to the pair. Write it to a
 * blank tag with the reader's app (or the native app), then stick it on.
 */
export async function issueOurEpcAction(unitIdRaw: string): Promise<{ ok: boolean; message: string; epc?: string }> {
  const parsed = uuid.safeParse(unitIdRaw);
  if (!parsed.success) return { ok: false, message: "Invalid pair." };
  const supabase = await requireStaffPermission("manage_inventory");
  const { data: serial, error } = await supabase.rpc("next_rfid_serial");
  if (error || serial == null) return { ok: false, message: "Could not get a serial number." };
  const epc = encodeOurEpc(Number(serial), gidManager());
  const { error: insErr } = await supabase.from("rfid_tags").insert({
    epc,
    unit_id: parsed.data,
    kind: "ours",
    scheme: "GID-96",
    serial: String(serial),
    status: "active",
    linked_at: new Date().toISOString(),
    note: "Issued by Shoeboxx; write to a blank tag",
  });
  if (insErr) return { ok: false, message: "Could not save the new tag." };
  revalidatePath("/admin/rfid");
  return { ok: true, message: "New tag number ready to write.", epc };
}

// ---------------------------------------------------------------------------
// Count sessions
// ---------------------------------------------------------------------------

const startSchema = z.object({
  zone: z.string().trim().max(60).optional(),
  note: z.string().trim().max(500).optional(),
});

export async function startCountAction(input: { zone?: string; note?: string }): Promise<{ ok: boolean; message: string; id?: string }> {
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the zone name." };
  const supabase = await requireStaffPermission("manage_inventory");
  const { data, error } = await supabase
    .from("rfid_counts")
    .insert({ zone: parsed.data.zone || null, note: parsed.data.note || null })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: "Could not start the count." };
  revalidatePath("/admin/rfid");
  return { ok: true, message: "Count started.", id: data.id };
}

const readsSchema = z.object({
  countId: uuid,
  epcs: z.array(z.string().max(80)).min(1).max(2000),
});

/** Batch of reads from the reader page. Returns how many tags were new to this count. */
export async function recordReadsAction(input: { countId: string; epcs: string[] }): Promise<{ ok: boolean; added: number; message?: string }> {
  const parsed = readsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, added: 0, message: "Bad batch." };
  const supabase = await requireStaffPermission("manage_inventory");
  const epcs = parsed.data.epcs.map((e) => cleanEpc(e)).filter((e): e is string => !!e);
  if (!epcs.length) return { ok: true, added: 0 };
  const { data, error } = await supabase.rpc("record_rfid_reads", { p_count_id: parsed.data.countId, p_epcs: epcs });
  if (error) return { ok: false, added: 0, message: error.message.includes("closed") ? "This count is closed." : "Could not save reads." };
  return { ok: true, added: data ?? 0 };
}

/** Close a count and save its totals for the history list. */
export async function closeCountAction(countIdRaw: string): Promise<{ ok: boolean; message: string }> {
  const parsed = uuid.safeParse(countIdRaw);
  if (!parsed.success) return { ok: false, message: "Invalid count." };
  const supabase = await requireStaffPermission("manage_inventory");

  const [readsRes, expectedRes, tagsRes] = await Promise.all([
    supabase.from("rfid_count_reads").select("epc, reads").eq("count_id", parsed.data).limit(20000),
    supabase.from("units").select("id, product_id, size, status, asking_price").in("status", ["available", "reserved"]).limit(20000),
    supabase.from("rfid_tags").select("epc, unit_id, status, last_seen_at").limit(20000),
  ]);
  const toCount = (u: { id: string; product_id: string; size: string; status: UnitStatus; asking_price: number }) => ({
    ...u,
    title: "",
    asking_price: Number(u.asking_price),
  });
  const seenEpcs = new Set((readsRes.data ?? []).map((r) => r.epc));
  const seenUnitIds = new Set(
    (tagsRes.data ?? []).filter((t) => t.unit_id && seenEpcs.has(t.epc)).map((t) => t.unit_id!),
  );
  const expected = (expectedRes.data ?? []).map(toCount);
  const expectedIds = new Set(expected.map((u) => u.id));
  const otherIds = [...seenUnitIds].filter((id) => !expectedIds.has(id));
  const { data: others } = otherIds.length
    ? await supabase.from("units").select("id, product_id, size, status, asking_price").in("id", otherIds.slice(0, 2000))
    : { data: [] as { id: string; product_id: string; size: string; status: UnitStatus; asking_price: number }[] };
  const r = buildCountReport({
    expectedUnits: expected,
    otherUnits: (others ?? []).map(toCount),
    tags: tagsRes.data ?? [],
    reads: readsRes.data ?? [],
  });
  const { error } = await supabase
    .from("rfid_counts")
    .update({
      status: "closed",
      closed_at: new Date().toISOString(),
      expected_units: r.expected,
      found_units: r.found.length,
      missing_units: r.missing.length,
      untagged_units: r.untagged.length,
      unexpected_tags: r.unexpected.length,
      unknown_tags: r.unknown.length,
    })
    .eq("id", parsed.data)
    .eq("status", "open");
  if (error) return { ok: false, message: "Could not close the count." };
  revalidatePath("/admin/rfid");
  return { ok: true, message: `Count closed: ${r.found.length} found, ${r.missing.length} missing.` };
}

export async function reopenCountAction(countIdRaw: string): Promise<{ ok: boolean; message: string }> {
  const parsed = uuid.safeParse(countIdRaw);
  if (!parsed.success) return { ok: false, message: "Invalid count." };
  const supabase = await requireStaffPermission("manage_inventory");
  const { error } = await supabase.from("rfid_counts").update({ status: "open", closed_at: null }).eq("id", parsed.data);
  if (error) return { ok: false, message: "Could not reopen." };
  revalidatePath("/admin/rfid");
  return { ok: true, message: "Count reopened. Keep scanning." };
}
