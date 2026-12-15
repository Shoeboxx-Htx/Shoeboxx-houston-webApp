import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requireInventoryView } from "@/lib/auth/profile";
import { getCountReport } from "@/lib/rfid/queries";
import { CountLive } from "@/components/admin/rfid/count-live";
import type { CountUnit } from "@/lib/rfid/count-report";

export const dynamic = "force-dynamic";

const usd = (n: number) => `$${Math.round(n).toLocaleString()}`;
const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        timeZone: "America/Chicago",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "never";

export default async function CountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requireInventoryView();
  const view = await getCountReport(id);
  if (!view) notFound();
  const { count, report, titles } = view;
  const canCount = can(me, "manage_inventory");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/rfid" className="text-xs text-muted-foreground hover:underline">
          ← RFID
        </Link>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
          Count{count.zone ? `: ${count.zone}` : ""}
        </h1>
        <p className="text-sm text-muted-foreground">
          Started {when(count.created_at)}
          {count.closed_at ? ` · finished ${when(count.closed_at)}` : " · in progress"}
        </p>
      </div>

      {canCount && (
        <CountLive
          countId={count.id}
          open={count.status === "open"}
          initialSeen={view.seenEpcs}
          expectedTags={view.expectedTags}
        />
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Tile label="Found" value={report.found.length} />
        <Tile label="Missing" value={report.missing.length} warn />
        <Tile label="No tag (can't count)" value={report.untagged.length} />
        <Tile label="Should be gone" value={report.unexpected.length} warn />
        <Tile label="Unknown tags" value={report.unknown.length} />
      </div>
      <p className="text-xs text-muted-foreground">
        {Math.round(report.coverage * 100)}% of tagged pairs found · {report.distinctTags.toLocaleString()} tags ·{" "}
        {report.totalReads.toLocaleString()} reads. Before marking anything lost, check the back room, holds and
        pickups.
      </p>

      <Section
        title="Missing"
        hint="In stock on the site and tagged, but not read. Look for these; if one is really gone, mark it sold or remove it."
      >
        {report.missing.map((u) => (
          <Row key={u.id} unit={u} extra={`last seen ${when(u.lastSeenAt)}`} />
        ))}
      </Section>

      <Section title="Should be gone" hint="Marked sold or removed, but its tag was read in the store. Was it handed over?">
        {report.unexpected.map((u) => (
          <Row key={u.id} unit={u} extra={`${u.status} · tag …${u.epc.slice(-6)}`} />
        ))}
      </Section>

      <Section title="Unknown tags" hint="Tags not linked to a pair yet. Scan one on the RFID page to link it.">
        {report.unknown.slice(0, 200).map((t) => (
          <li key={t.epc} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
            <span className="font-mono text-xs">{t.epc}</span>
            <span className="text-xs text-muted-foreground">
              {t.scheme ?? "non-standard"}
              {t.gtin ? ` · GTIN ${t.gtin.replace(/^0+/, "")}` : ""}
              {t.likelyProductId && titles[t.likelyProductId] ? ` · probably ${titles[t.likelyProductId]}` : ""}
              {` · ${t.reads} reads`}
            </span>
          </li>
        ))}
      </Section>

      <Section title="No tag" hint="In stock but untagged, so a count can't see them. Link a tag or issue one of ours.">
        {report.untagged.map((u) => (
          <Row key={u.id} unit={u} />
        ))}
      </Section>

      <Section title="Found" hint="" collapsed>
        {report.found.map((u) => (
          <Row key={u.id} unit={u} />
        ))}
      </Section>
    </div>
  );
}

function Tile({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <p className={`text-2xl font-semibold tabular-nums ${warn && value > 0 ? "text-amber-600" : ""}`}>
        {value.toLocaleString()}
      </p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function Section({
  title,
  hint,
  collapsed,
  children,
}: {
  title: string;
  hint: string;
  collapsed?: boolean;
  children: React.ReactNode[];
}) {
  if (!children.length) return null;
  return (
    <details open={!collapsed} className="rounded-xl border border-border bg-card p-4">
      <summary className="cursor-pointer text-sm font-semibold">
        {title} <span className="font-normal text-muted-foreground">({children.length})</span>
      </summary>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      <ul className="mt-2 divide-y divide-border/60">{children}</ul>
    </details>
  );
}

function Row({ unit, extra }: { unit: CountUnit; extra?: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
      <Link href={`/admin/products/${unit.product_id}`} className="hover:underline">
        {unit.title}
      </Link>
      <span className="text-xs tabular-nums text-muted-foreground">
        Size {unit.size} · {usd(unit.asking_price)}
        {extra ? ` · ${extra}` : ""}
      </span>
    </li>
  );
}
