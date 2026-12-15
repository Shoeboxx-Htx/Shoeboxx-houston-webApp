import Link from "next/link";
import { can, requireInventoryView } from "@/lib/auth/profile";
import { getRfidOverview, listCounts } from "@/lib/rfid/queries";
import { ScanPanel } from "@/components/admin/rfid/scan-panel";
import { StartCountForm } from "@/components/admin/rfid/count-live";
import { DeviceCheck } from "@/components/admin/rfid/device-check";

export const dynamic = "force-dynamic";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * RFID home: scan to receive / sell / look up, and full-store counts.
 * Any staff can look up; linking tags and counting need manage_inventory;
 * selling needs mark_sold.
 */
export default async function RfidPage() {
  const me = await requireInventoryView();
  const canLink = can(me, "manage_inventory");
  const canSell = can(me, "mark_sold");
  const [overview, counts] = await Promise.all([getRfidOverview(), listCounts(20)]);
  const untagged = Math.max(0, overview.stockUnits - overview.taggedUnits);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">RFID</h1>
          <p className="text-sm text-muted-foreground">
            Scan a tag to see the pair, sell it, or link a new tag. Count the whole store in minutes.
          </p>
        </div>
        <Link href="/admin/rfid/setup" className="text-sm text-primary hover:underline">
          Reader setup (no app needed)
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Tile label="Pairs in stock" value={overview.stockUnits} />
        <Tile label="Tagged" value={overview.taggedUnits} />
        <Tile label="Need a tag" value={untagged} warn={untagged > 0} />
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Scan</h2>
        <ScanPanel canLink={canLink} canSell={canSell} />
        <DeviceCheck />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Counts</h2>
        {canLink && <StartCountForm />}
        {counts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No counts yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="px-3 py-2 font-medium">Started</th>
                  <th className="px-3 py-2 font-medium">Label</th>
                  <th className="px-3 py-2 text-right font-medium">Found</th>
                  <th className="px-3 py-2 text-right font-medium">Missing</th>
                  <th className="px-3 py-2 text-right font-medium">No tag</th>
                  <th className="px-3 py-2 text-right font-medium">Should be gone</th>
                </tr>
              </thead>
              <tbody>
                {counts.map((c) => (
                  <tr key={c.id} className="border-b border-border/60 last:border-0">
                    <td className="px-3 py-2">
                      <Link href={`/admin/rfid/count/${c.id}`} className="hover:underline">
                        {when(c.created_at)}
                      </Link>
                      {c.status === "open" && <span className="ml-2 rounded bg-primary/10 px-1.5 text-[11px] text-primary">open</span>}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{c.zone ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.found_units ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.missing_units ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.untagged_units ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.unexpected_tags ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Tile({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <p className={`text-2xl font-semibold tabular-nums ${warn ? "text-amber-600" : ""}`}>{value.toLocaleString()}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
