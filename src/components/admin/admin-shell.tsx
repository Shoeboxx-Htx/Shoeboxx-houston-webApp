"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  LayoutGrid,
  Plus,
  Receipt,
  BarChart3,
  ClipboardList,
  Upload,
  Users,
  CalendarClock,
  Tag,
  Mail,
  Inbox,
  LogOut,
  MoreHorizontal,
  Contact,
  Layers,
  UserSearch,
  RadioTower,
  Wallet,
  Megaphone,
  Repeat,
  TrendingDown,
  ScanLine,
  Settings,
  QrCode,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Wordmark } from "@/components/brand/wordmark";
import { signOutAction } from "@/lib/actions/auth";
import type { AppRole, StaffPermission } from "@/lib/constants";

interface NavDef {
  label: string;
  href: string;
  icon: typeof LayoutGrid;
  exact?: boolean;
  perm?: StaffPermission;
  /** Visible with any of these. */
  anyPerm?: StaffPermission[];
  ownerOnly?: boolean;
}

const NAV: NavDef[] = [
  { label: "Catalog", href: "/admin", icon: LayoutGrid, exact: true },
  { label: "Scan", href: "/admin/scan", icon: ScanLine },
  { label: "Add", href: "/admin/products/new", icon: Plus, perm: "manage_inventory" },
  { label: "Inbox", href: "/admin/inquiries", icon: Inbox, perm: "manage_inquiries" },
  { label: "Orders", href: "/admin/orders", icon: Receipt, perm: "manage_orders" },
  { label: "Daily check", href: "/admin/daily-check", icon: Wallet, perm: "mark_sold" },
  { label: "Labels", href: "/admin/labels", icon: QrCode, perm: "manage_inventory" },
  { label: "Drops", href: "/admin/drops", icon: CalendarClock, perm: "manage_preorders" },
  { label: "Deals", href: "/admin/deals", icon: Tag, perm: "manage_deals" },
  { label: "Email", href: "/admin/email", icon: Mail, perm: "manage_email" },
  { label: "Analytics", href: "/admin/analytics", icon: BarChart3, perm: "view_financials" },
  { label: "Pricing", href: "/admin/pricing", icon: TrendingDown, perm: "view_financials" },
  { label: "Hunt List", href: "/admin/waitlist", icon: ClipboardList, perm: "manage_orders" },
  { label: "Register", href: "/admin/register", icon: UserSearch, anyPerm: ["mark_sold", "manage_customers"] },
  { label: "RFID", href: "/admin/rfid", icon: RadioTower },
  { label: "Customers", href: "/admin/customers", icon: Contact, perm: "manage_customers" },
  { label: "Swipes", href: "/admin/swipes", icon: Layers, perm: "manage_customers" },
  { label: "Trade-ins", href: "/admin/trade-ins", icon: Repeat, perm: "manage_credit" },
  { label: "Credit", href: "/admin/credit", icon: Wallet, perm: "manage_credit" },
  { label: "Stories", href: "/admin/stories", icon: Megaphone, perm: "manage_marketing" },
  { label: "Import", href: "/admin/import", icon: Upload, perm: "manage_inventory" },
  { label: "Team", href: "/admin/team", icon: Users, ownerOnly: true },
  { label: "Settings", href: "/admin/settings", icon: Settings, ownerOnly: true },
];

function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname.startsWith(href);
}

export function AdminShell({
  email,
  role,
  permissions,
  badges = {},
  children,
}: {
  email: string;
  role: AppRole;
  permissions: Record<string, boolean>;
  /** Count shown next to a nav item, keyed by its label (e.g. open inquiries). */
  badges?: Record<string, number>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  const canSee = (n: NavDef) => {
    if (n.ownerOnly) return role === "owner";
    if (n.anyPerm) return role === "owner" || n.anyPerm.some((p) => permissions[p] === true);
    if (!n.perm) return true;
    return role === "owner" || permissions[n.perm] === true;
  };
  const nav = NAV.filter(canSee);
  // Phone bottom bar: up to 4 everyday tabs + "More" for everything else.
  const mobileNav = nav
    .filter((n) => ["Catalog", "Scan", "Orders", "Add", "Inbox", "Analytics", "Team"].includes(n.label))
    .slice(0, 4);
  const moreNav = nav.filter((n) => !mobileNav.includes(n));
  const moreActive = moreNav.some((n) => isActive(pathname, n.href, n.exact));
  const moreBadge = moreNav.reduce((sum, n) => sum + (badges[n.label] ?? 0), 0);

  return (
    <div className="flex min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-border bg-sidebar lg:flex">
        <div className="flex h-16 items-center border-b border-border px-5">
          <Link href="/admin" className="rounded bg-[#0a0a0a] px-3 py-2">
            <Wordmark className="text-xl" houston={false} onDark />
          </Link>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {nav.map(({ label, href, icon: Icon, exact }) => (
            <Link
              key={label}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive(pathname, href, exact)
                  ? "bg-secondary text-foreground"
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
              {(badges[label] ?? 0) > 0 && (
                <span className="ml-auto rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums text-primary-foreground">
                  {badges[label]}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <div className="border-t border-border p-3">
          <p className="truncate px-3 pb-2 text-xs text-muted-foreground">{email}</p>
          <form action={signOutAction}>
            <button className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground">
              <LogOut className="size-4" />
              Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="flex h-14 items-center justify-between border-b border-border px-4 lg:hidden">
          <Link href="/admin" className="rounded bg-[#0a0a0a] px-2.5 py-1.5">
            <Wordmark className="text-lg" houston={false} onDark />
          </Link>
          <form action={signOutAction}>
            <button className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <LogOut className="size-4" />
              Sign out
            </button>
          </form>
        </header>

        <main className="flex-1 px-4 pb-24 pt-5 sm:px-6 lg:pb-8 lg:pt-6">
          {children}
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-background lg:hidden">
        {mobileNav.map(({ label, href, icon: Icon, exact }) => (
          <Link
            key={label}
            href={href}
            className={cn(
              "flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium",
              isActive(pathname, href, exact) ? "text-foreground" : "text-muted-foreground",
            )}
          >
            <span className="relative">
              <Icon className="size-5" />
              {(badges[label] ?? 0) > 0 && (
                <span className="absolute -right-2 -top-1.5 rounded-full bg-primary px-1 text-[9px] font-semibold leading-tight tabular-nums text-primary-foreground">
                  {badges[label]}
                </span>
              )}
            </span>
            {label}
          </Link>
        ))}

        {moreNav.length > 0 && (
          <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
            <SheetTrigger
              className={cn(
                "flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium",
                moreActive ? "text-foreground" : "text-muted-foreground",
              )}
              aria-label="More pages"
            >
              <span className="relative">
                <MoreHorizontal className="size-5" />
                {moreBadge > 0 && (
                  <span className="absolute -right-2 -top-1.5 rounded-full bg-primary px-1 text-[9px] font-semibold leading-tight tabular-nums text-primary-foreground">
                    {moreBadge}
                  </span>
                )}
              </span>
              More
            </SheetTrigger>
            {/* Portaled outside the admin wrapper, so re-apply the admin theme. */}
            <SheetContent side="bottom" className="admin-theme rounded-t-2xl border-border bg-background pb-[max(1rem,env(safe-area-inset-bottom))]">
              <SheetTitle className="px-4 pt-4 font-display text-sm uppercase tracking-widest text-foreground">
                More
              </SheetTitle>
              <ul className="grid grid-cols-3 gap-2 px-4">
                {moreNav.map(({ label, href, icon: Icon, exact }) => (
                  <li key={label}>
                    <Link
                      href={href}
                      onClick={() => setMoreOpen(false)}
                      className={cn(
                        "relative flex flex-col items-center gap-1.5 rounded-xl border border-border px-2 py-3 text-xs font-medium",
                        isActive(pathname, href, exact)
                          ? "bg-secondary text-foreground"
                          : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                      )}
                    >
                      <Icon className="size-5" />
                      {label}
                      {(badges[label] ?? 0) > 0 && (
                        <span className="absolute right-2 top-2 rounded-full bg-primary px-1.5 text-[10px] font-semibold tabular-nums text-primary-foreground">
                          {badges[label]}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="truncate px-4 text-xs text-muted-foreground">{email}</p>
            </SheetContent>
          </Sheet>
        )}
      </nav>
    </div>
  );
}
