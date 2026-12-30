import Link from "next/link";
import { ArrowRight, Camera, Megaphone, QrCode, RadioTower, Receipt, ScanLine, Smartphone, UserSearch } from "lucide-react";
import { can, getMyProfile } from "@/lib/auth/profile";
import { getAdminHiddenPages, getHomeCounts, getOpenInquiryCount } from "@/lib/queries/admin";
import { ALL_ADMIN_PAGES, canOpenPage } from "@/lib/admin-nav";

export const dynamic = "force-dynamic";

/** Big everyday actions, in order. Each shows only if the person can open it. */
const ACTIONS = [
  { page: "add", title: "Add a pair", hint: "Snap photos, scan the box, set size and price.", icon: Camera },
  { page: "scan", title: "Scan & sell", hint: "Scan a label, tag or barcode to find or sell a pair.", icon: ScanLine },
  { page: "labels", title: "Print QR labels", hint: "Stick one on each pair, then scan it to find or sell it.", icon: QrCode },
  { page: "orders", title: "Orders", hint: "Pack, ship and hand over pickups.", icon: Receipt },
  { page: "social", title: "Post to Instagram or TikTok", hint: "Story, post or video, with the caption written.", icon: Megaphone },
  { page: "register", title: "Look up a customer", hint: "Sizes, Hunt List and credit at the counter.", icon: UserSearch },
  { page: "rfid", title: "Count the store", hint: "Walk the floor with the RFID reader.", icon: RadioTower },
] as const;

export default async function AdminHomePage() {
  const me = await getMyProfile();
  if (!me) return null; // layout already redirects
  const hidden = await getAdminHiddenPages();
  const off = new Set(hidden);
  const pageById = new Map(ALL_ADMIN_PAGES.map((p) => [p.id, p]));
  const open = (id: string) => {
    const p = pageById.get(id);
    return !!p && (p.core || !off.has(id)) && canOpenPage(p, me.role, me.permissions);
  };

  const [counts, inbox] = await Promise.all([
    getHomeCounts({ orders: can(me, "manage_orders"), inventory: can(me, "manage_inventory") }),
    open("inbox") ? getOpenInquiryCount() : 0,
  ]);

  const needs = [
    open("orders") && counts.toShip > 0 && { label: "to pack and ship", n: counts.toShip, href: "/admin/orders" },
    open("orders") && counts.pickupsWaiting > 0 && { label: "pickups waiting", n: counts.pickupsWaiting, href: "/admin/orders" },
    open("inbox") && inbox > 0 && { label: "new in the inbox", n: inbox, href: "/admin/inquiries" },
    open("products") && counts.drafts > 0 && { label: "drafts not live yet", n: counts.drafts, href: "/admin/products?filter=draft" },
  ].filter((x): x is { label: string; n: number; href: string } => !!x);

  const actions = ACTIONS.filter((a) => open(a.page)).map((a) => ({ ...a, href: pageById.get(a.page)!.href }));
  const first = (me.fullName ?? "").trim().split(/\s+/)[0];

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="font-display text-3xl uppercase tracking-wide text-foreground">
          {first ? `Hey ${first}` : "Home"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {needs.length > 0 ? "Here's what needs you." : "All caught up. Nothing is waiting on you."}
        </p>
      </div>

      {needs.length > 0 && (
        <section aria-label="Needs you" className="grid gap-3 sm:grid-cols-2">
          {needs.map((n) => (
            <Link
              key={n.label}
              href={n.href}
              className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground/30"
            >
              <span className="price font-display text-4xl leading-none text-foreground">{n.n}</span>
              <span className="flex-1 text-sm text-foreground">{n.label}</span>
              <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Link>
          ))}
        </section>
      )}

      {actions.length > 0 && (
        <section aria-label="Quick actions" className="space-y-3">
          {actions.map((a, i) => {
            const Icon = a.icon;
            return (
              <Link
                key={a.page}
                href={a.href}
                className={
                  i === 0
                    ? "flex items-center gap-4 rounded-2xl bg-primary p-5 text-primary-foreground transition-opacity hover:opacity-95"
                    : "flex items-center gap-4 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-foreground/30"
                }
              >
                <span
                  className={
                    i === 0
                      ? "flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-foreground/10"
                      : "flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary"
                  }
                >
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{a.title}</span>
                  <span className={i === 0 ? "block text-sm opacity-80" : "block text-sm text-muted-foreground"}>
                    {a.hint}
                  </span>
                </span>
                <ArrowRight className="size-4 shrink-0 opacity-60" />
              </Link>
            );
          })}
        </section>
      )}

      <section className="flex gap-3 rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
        <Smartphone className="mt-0.5 size-5 shrink-0" />
        <p>
          <b className="text-foreground">No app store needed.</b> On iPhone, open this page in Safari, tap Share, then{" "}
          <b className="text-foreground">Add to Home Screen</b>. On Android, Chrome&rsquo;s menu has{" "}
          <b className="text-foreground">Install app</b>. It opens full screen like an app, and every update to the site
          shows up right away.
        </p>
      </section>
    </div>
  );
}
