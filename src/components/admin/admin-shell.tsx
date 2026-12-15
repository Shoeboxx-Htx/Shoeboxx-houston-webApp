"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { LogOut, MoreHorizontal, Store } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Wordmark } from "@/components/brand/wordmark";
import { signOutAction } from "@/lib/actions/auth";
import { isActivePath, visibleSections, type AdminPage } from "@/lib/admin-nav";
import type { AppRole } from "@/lib/constants";

/** Phone tab bar: these first (in this order), the rest go under More. */
const TAB_BAR = ["home", "scan", "add", "orders", "products"];

function Badge({ n, className }: { n: number; className?: string }) {
  if (n <= 0) return null;
  return (
    <span
      className={cn(
        "rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 tabular-nums text-primary-foreground",
        className,
      )}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

export function AdminShell({
  email,
  role,
  permissions,
  hiddenPages = [],
  badges = {},
  children,
}: {
  email: string;
  role: AppRole;
  permissions: Record<string, boolean>;
  /** Pages the owner switched off for the whole shop. */
  hiddenPages?: string[];
  /** Count next to a menu item, keyed by page id (e.g. inbox, orders). */
  badges?: Record<string, number>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  const sections = useMemo(() => visibleSections(role, permissions, hiddenPages), [role, permissions, hiddenPages]);
  const pages = sections.flatMap((s) => s.pages);

  // Only the most specific match is active (Add product, not also Products).
  const activeId = pages
    .filter((p) => isActivePath(pathname, p))
    .sort((a, b) => b.href.length - a.href.length)[0]?.id;

  const tabs = TAB_BAR.map((id) => pages.find((p) => p.id === id))
    .filter((p): p is AdminPage => !!p)
    .slice(0, 4);
  const more = pages.filter((p) => !tabs.includes(p));
  const moreActive = more.some((p) => p.id === activeId);
  const moreBadge = more.reduce((sum, p) => sum + (badges[p.id] ?? 0), 0);

  return (
    <div className="flex min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-sidebar lg:flex">
        <div className="flex h-16 items-center px-5">
          <Link href="/" title="Go to the store" aria-label="Go to the store" className="rounded bg-[#0a0a0a] px-3 py-2">
            <Wordmark className="text-xl" houston={false} onDark />
          </Link>
        </div>
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4" aria-label="Admin">
          {sections.map((s) => (
            <div key={s.title ?? "top"}>
              {s.title && (
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/80">
                  {s.title}
                </p>
              )}
              <ul className="space-y-0.5">
                {s.pages.map((p) => {
                  const Icon = p.icon;
                  const on = p.id === activeId;
                  return (
                    <li key={p.id}>
                      <Link
                        href={p.href}
                        aria-current={on ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                          on
                            ? "bg-secondary text-foreground shadow-[inset_3px_0_0_var(--gold-deep)]"
                            : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                        )}
                      >
                        <Icon className="size-4 shrink-0" />
                        <span className="truncate">{p.label}</span>
                        <Badge n={badges[p.id] ?? 0} className="ml-auto" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="border-t border-border p-3">
          <Link
            href="/"
            className="mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <Store className="size-4" />
            View store
          </Link>
          <p className="truncate px-3 pb-2 text-xs text-muted-foreground">{email}</p>
          <form action={signOutAction}>
            <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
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
          <Link href="/" title="Go to the store" aria-label="Go to the store" className="rounded bg-[#0a0a0a] px-2.5 py-1.5">
            <Wordmark className="text-lg" houston={false} onDark />
          </Link>
          <form action={signOutAction}>
            <button className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <LogOut className="size-4" />
              Sign out
            </button>
          </form>
        </header>

        <main className="flex-1 px-4 pb-28 pt-5 sm:px-6 lg:pb-10 lg:pt-8">{children}</main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        aria-label="Admin"
      >
        {tabs.map((p) => {
          const Icon = p.icon;
          return (
            <Link
              key={p.id}
              href={p.href}
              aria-current={p.id === activeId ? "page" : undefined}
              className={cn(
                "flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium",
                p.id === activeId ? "text-foreground" : "text-muted-foreground",
              )}
            >
              <span className="relative">
                <Icon className="size-5" />
                <Badge n={badges[p.id] ?? 0} className="absolute -right-3 -top-1.5" />
              </span>
              {p.id === "add" ? "Add" : p.label}
            </Link>
          );
        })}

        {more.length > 0 && (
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
                <Badge n={moreBadge} className="absolute -right-3 -top-1.5" />
              </span>
              More
            </SheetTrigger>
            {/* Portaled outside the admin wrapper, so re-apply the admin theme. */}
            <SheetContent
              side="bottom"
              className="admin-theme max-h-[85dvh] overflow-y-auto rounded-t-2xl border-border bg-background pb-[max(1rem,env(safe-area-inset-bottom))]"
            >
              <SheetTitle className="sr-only">More pages</SheetTitle>
              <div className="space-y-4 px-4 pt-4">
                {sections.map((s) => {
                  const list = s.pages.filter((p) => more.includes(p));
                  if (list.length === 0) return null;
                  return (
                    <div key={s.title ?? "top"}>
                      {s.title && (
                        <p className="pb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                          {s.title}
                        </p>
                      )}
                      <ul className="grid grid-cols-3 gap-2">
                        {list.map((p) => {
                          const Icon = p.icon;
                          return (
                            <li key={p.id}>
                              <Link
                                href={p.href}
                                onClick={() => setMoreOpen(false)}
                                className={cn(
                                  "relative flex h-full flex-col items-center gap-1.5 rounded-xl border border-border px-2 py-3 text-center text-xs font-medium",
                                  p.id === activeId
                                    ? "bg-secondary text-foreground"
                                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                                )}
                              >
                                <Icon className="size-5" />
                                {p.label}
                                <Badge n={badges[p.id] ?? 0} className="absolute right-1.5 top-1.5" />
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
                <p className="truncate text-xs text-muted-foreground">{email}</p>
              </div>
            </SheetContent>
          </Sheet>
        )}
      </nav>
    </div>
  );
}
