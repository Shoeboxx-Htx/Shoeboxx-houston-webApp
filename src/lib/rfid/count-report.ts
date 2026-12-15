/**
 * Count report: what a count session saw vs. what should be on the floor.
 * Pure, so the rules are testable.
 *
 *   found       — expected pair, at least one of its tags was read
 *   missing     — expected pair with tags, none read  -> go look / investigate
 *   untagged    — expected pair with no tag: RFID can't count it -> tag it
 *   unexpected  — a tag on a pair marked sold/removed was read -> sale not
 *                 handed over, or marked sold by mistake
 *   unknown     — tag we've never linked -> link it to a pair (receive)
 *
 * "Expected" = available or reserved (a reserved pair is mid-checkout and
 * still physically here).
 */
import { decodeEpc, type DecodedEpc } from "@/lib/rfid/epc";

export interface CountUnit {
  id: string;
  product_id: string;
  size: string;
  status: "available" | "reserved" | "sold" | "removed";
  title: string;
  asking_price: number;
}

export interface CountTag {
  epc: string;
  unit_id: string | null;
  status: "active" | "retired";
  last_seen_at?: string | null;
}

export interface CountRead {
  epc: string;
  reads: number;
}

export interface UnknownTag extends DecodedEpc {
  reads: number;
  /** Product we've seen with this GTIN before (from other linked tags). */
  likelyProductId: string | null;
}

export interface CountReport {
  expected: number;
  found: CountUnit[];
  missing: (CountUnit & { lastSeenAt: string | null })[];
  untagged: CountUnit[];
  unexpected: (CountUnit & { epc: string })[];
  unknown: UnknownTag[];
  totalReads: number;
  distinctTags: number;
  /** Share of tagged expected pairs that were found (0–1). */
  coverage: number;
}

export function buildCountReport(input: {
  expectedUnits: CountUnit[];
  /** Units linked to seen tags that aren't expected (sold/removed). */
  otherUnits: CountUnit[];
  tags: CountTag[];
  reads: CountRead[];
  /** gtin-14 -> product id, learned from tags already linked. */
  gtinProducts?: ReadonlyMap<string, string>;
}): CountReport {
  const seen = new Map(input.reads.map((r) => [r.epc.toUpperCase(), r.reads]));
  const tagsByEpc = new Map(input.tags.map((t) => [t.epc.toUpperCase(), t]));
  const tagsByUnit = new Map<string, CountTag[]>();
  for (const t of input.tags) {
    if (!t.unit_id || t.status !== "active") continue;
    const arr = tagsByUnit.get(t.unit_id) ?? [];
    arr.push(t);
    tagsByUnit.set(t.unit_id, arr);
  }

  const found: CountUnit[] = [];
  const missing: (CountUnit & { lastSeenAt: string | null })[] = [];
  const untagged: CountUnit[] = [];
  for (const u of input.expectedUnits) {
    const tags = tagsByUnit.get(u.id) ?? [];
    if (!tags.length) untagged.push(u);
    else if (tags.some((t) => seen.has(t.epc.toUpperCase()))) found.push(u);
    else {
      const last = tags.map((t) => t.last_seen_at).filter((x): x is string => !!x).sort().pop() ?? null;
      missing.push({ ...u, lastSeenAt: last });
    }
  }

  const expectedIds = new Set(input.expectedUnits.map((u) => u.id));
  const others = new Map(input.otherUnits.map((u) => [u.id, u]));
  const unexpected: (CountUnit & { epc: string })[] = [];
  const unknown: UnknownTag[] = [];
  const reportedUnexpected = new Set<string>();
  for (const [epc, reads] of seen) {
    const tag = tagsByEpc.get(epc);
    if (!tag || !tag.unit_id) {
      const d = decodeEpc(epc);
      unknown.push({ ...d, reads, likelyProductId: d.gtin ? (input.gtinProducts?.get(d.gtin) ?? null) : null });
      continue;
    }
    if (expectedIds.has(tag.unit_id) || reportedUnexpected.has(tag.unit_id)) continue;
    const u = others.get(tag.unit_id);
    if (u) {
      unexpected.push({ ...u, epc });
      reportedUnexpected.add(u.id);
    }
  }

  const tagged = found.length + missing.length;
  return {
    expected: input.expectedUnits.length,
    found,
    missing: missing.sort((a, b) => (a.lastSeenAt ?? "").localeCompare(b.lastSeenAt ?? "")),
    untagged,
    unexpected,
    unknown: unknown.sort((a, b) => b.reads - a.reads),
    totalReads: [...seen.values()].reduce((s, n) => s + n, 0),
    distinctTags: seen.size,
    coverage: tagged ? found.length / tagged : 0,
  };
}
