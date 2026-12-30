"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { HIDEABLE_PAGES, type AdminPage } from "@/lib/admin-nav";
import { setHiddenPages } from "@/lib/actions/admin-team";

/** The owner picks which admin pages show in the menu. Nothing is deleted. */
export function MenuPages({ hiddenPages }: { hiddenPages: string[] }) {
  const router = useRouter();
  const [hidden, setHidden] = useState<string[]>(hiddenPages);
  const [isPending, startTransition] = useTransition();

  const toggle = (id: string, show: boolean) => {
    const next = show ? hidden.filter((h) => h !== id) : [...hidden, id];
    setHidden(next);
    startTransition(async () => {
      const res = await setHiddenPages({ hidden: next });
      if (!res.ok) {
        toast.error(res.message ?? "Couldn't save.");
        setHidden(hidden);
      } else router.refresh();
    });
  };

  const group = (title: string, pages: AdminPage[]) => (
    <div>
      <h3 className="mb-2 text-sm font-medium text-foreground">{title}</h3>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
        {pages.map((p) => {
          const Icon = p.icon;
          return (
            <li key={p.id}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-3">
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground">{p.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{p.hint}</span>
                </span>
                <Switch
                  checked={!hidden.includes(p.id)}
                  disabled={isPending}
                  onCheckedChange={(v) => toggle(p.id, v)}
                />
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <section id="menu" className="scroll-mt-20 space-y-4">
      <div>
        <h2 className="font-display text-lg uppercase tracking-wide text-foreground">Admin menu</h2>
        <p className="text-sm text-muted-foreground">
          Switch a page on when you need it, off when you don&rsquo;t. It changes the menu for everyone. Nothing is
          deleted.
        </p>
      </div>
      {group("Extras", HIDEABLE_PAGES.filter((p) => p.extra))}
      {group("Everyday", HIDEABLE_PAGES.filter((p) => !p.extra))}
    </section>
  );
}
