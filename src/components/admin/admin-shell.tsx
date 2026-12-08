"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
  ownerOnly?: boolean;
}

const NAV: NavDef[] = [
  { label: "Catalog", href: "/admin", icon: LayoutGrid, exact: true },
  { label: "Add", href: "/admin/products/new", icon: Plus, perm: "manage_inventory" },
  { label: "Inbox", href: "/admin/inquiries", icon: Inbox, perm: "manage_inquiries" },
  { label: "Orders", href: "/admin/orders", icon: Receipt, perm: "manage_orders" },
  { label: "Drops", href: "/admin/drops", icon: CalendarClock, perm: "manage_preorders" },
  { label: "Deals", href: "/admin/deals", icon: Tag, perm: "manage_deals" },
  { label: "Email", href: "/admin/email", icon: Mail, perm: "manage_email" },
  { label: "Analytics", href: "/admin/analytics", icon: BarChart3, perm: "view_financials" },
  { label: "Waitlist", href: "/admin/waitlist", icon: ClipboardList, perm: "manage_orders" },
  { label: "Import", href: "/admin/import", icon: Upload, perm: "manage_inventory" },
  { label: "Team", href: "/admin/team", icon: Users, ownerOnly: true },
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

  const canSee = (n: NavDef) => {
    if (n.ownerOnly) return role === "owner";
    if (!n.perm) return true;
    return role === "owner" || permissions[n.perm] === true;
  };
  const nav = NAV.filter(canSee);
  const mobileNav = nav
    .filter((n) => ["Catalog", "Add", "Inbox", "Orders", "Analytics", "Team"].includes(n.label))
    .slice(0, 4);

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
      </nav>
    </div>
  );
}
