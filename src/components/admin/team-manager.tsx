"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ChevronDown, KeyRound, Pause, Play, Shield, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import {
  PERMISSION_GROUPS,
  PERMISSION_META,
  ROLE_PRESETS,
  STAFF_PERMISSIONS,
  type StaffPermission,
} from "@/lib/constants";
import { HIDEABLE_PAGES, visibleSections } from "@/lib/admin-nav";
import {
  createStaff,
  deleteStaff,
  renameStaff,
  resetStaffPassword,
  setHiddenPages,
  setStaffPaused,
  updateStaffPermissions,
} from "@/lib/actions/admin-team";
import type { StaffMember } from "@/lib/queries/admin";

type Perms = Record<StaffPermission, boolean>;

const field =
  "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-base sm:text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
const btn = "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-60";
const btnPrimary = `${btn} bg-primary text-primary-foreground hover:opacity-90`;
const btnQuiet = `${btn} border border-border text-foreground hover:bg-secondary`;

/** "See products" comes with selling or editing, so it can't be off with those on. */
const IMPLIES_VIEW: StaffPermission[] = ["manage_inventory", "mark_sold"];

function toPerms(from: Record<string, boolean> = {}): Perms {
  return Object.fromEntries(STAFF_PERMISSIONS.map((p) => [p, from[p] === true])) as Perms;
}

function fromPreset(perms: StaffPermission[]): Perms {
  return toPerms(Object.fromEntries(perms.map((p) => [p, true])));
}

function presetOf(perms: Perms): string | null {
  return (
    ROLE_PRESETS.find((r) => STAFF_PERMISSIONS.every((p) => perms[p] === r.perms.includes(p)))?.id ?? null
  );
}

function tempPassword(): string {
  const words = ["kicks", "laces", "sole", "retro", "box", "drop", "court", "suede", "mesh", "heel"];
  const pick = () => words[Math.floor(Math.random() * words.length)];
  return `${pick()}-${pick()}-${Math.floor(1000 + Math.random() * 9000)}`;
}

export function TeamManager({
  staff,
  currentUserId,
  hiddenPages,
}: {
  staff: StaffMember[];
  currentUserId: string;
  hiddenPages: string[];
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const people = staff.filter((m) => m.role === "staff");
  const owners = staff.filter((m) => m.role === "owner");

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        {adding ? (
          <AddPerson
            hiddenPages={hiddenPages}
            onClose={() => setAdding(false)}
            onDone={() => {
              setAdding(false);
              router.refresh();
            }}
          />
        ) : (
          <button onClick={() => setAdding(true)} className={btnPrimary}>
            <UserPlus className="size-4" /> Add a person
          </button>
        )}

        {people.length === 0 && !adding && (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            No staff yet. Add someone and pick what they can use.
          </p>
        )}

        {people.map((m) => (
          <PersonCard key={m.id} member={m} hiddenPages={hiddenPages} onDone={() => router.refresh()} />
        ))}

        {owners.map((m) => (
          <div key={m.id} className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
            <Shield className="size-4 text-[var(--gold-deep)]" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">
                {m.fullName || m.email} {m.id === currentUserId && <span className="text-muted-foreground">(you)</span>}
              </p>
              <p className="text-xs text-muted-foreground">Owner: everything, always.</p>
            </div>
          </div>
        ))}
      </section>

      <MenuPages hiddenPages={hiddenPages} />
    </div>
  );
}

function AddPerson({
  hiddenPages,
  onClose,
  onDone,
}: {
  hiddenPages: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState(tempPassword);
  const [fullName, setFullName] = useState("");
  const [perms, setPerms] = useState<Perms>(fromPreset(ROLE_PRESETS[0].perms));

  const save = () =>
    startTransition(async () => {
      const res = await createStaff({ email, password, fullName: fullName || undefined, permissions: perms });
      if (res.ok) {
        toast.success(`Account made. Give ${fullName || email} the password: ${password}`, { duration: 12000 });
        onDone();
      } else toast.error(res.message ?? "Could not create account.");
    });

  return (
    <div className="space-y-5 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 className="font-display text-lg uppercase tracking-wide text-foreground">New person</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Name</span>
          <input className={field} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Jordan" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Email (their login)</span>
          <input className={field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">Temporary password</span>
          <div className="flex gap-2">
            <input className={cn(field, "font-mono")} value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className={btnQuiet} onClick={() => setPassword(tempPassword())}>
              New
            </button>
          </div>
          <span className="mt-1 block text-xs text-muted-foreground">
            They can change it from &ldquo;Forgot password&rdquo; on the login page.
          </span>
        </label>
      </div>
      <AccessEditor perms={perms} onChange={setPerms} hiddenPages={hiddenPages} />
      <div className="flex gap-2">
        <button onClick={save} disabled={isPending || !email} className={btnPrimary}>
          {isPending ? "Creating…" : "Create account"}
        </button>
        <button onClick={onClose} className={btnQuiet}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function PersonCard({
  member,
  hiddenPages,
  onDone,
}: {
  member: StaffMember;
  hiddenPages: string[];
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const saved = useMemo(() => toPerms(member.permissions), [member.permissions]);
  const [perms, setPerms] = useState<Perms>(saved);
  const [name, setName] = useState(member.fullName ?? "");
  const paused = member.permissions.paused === true;
  const dirty = STAFF_PERMISSIONS.some((p) => perms[p] !== saved[p]);
  const preset = ROLE_PRESETS.find((r) => r.id === presetOf(saved));
  const pageCount = visibleSections("staff", saved, hiddenPages).flatMap((s) => s.pages).length;

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>, ok: string, refresh = true) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(ok);
        if (refresh) onDone();
      } else toast.error(res.message ?? "Something went wrong.");
    });

  return (
    <div className={cn("rounded-2xl border bg-card", paused ? "border-dashed border-border opacity-80" : "border-border")}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 p-4 text-left"
        aria-expanded={open}
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold uppercase text-foreground">
          {(member.fullName || member.email || "?").slice(0, 1)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-foreground">{member.fullName || member.email}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {paused ? "Paused: can't sign in" : `${preset?.label ?? "Custom"} · ${pageCount} pages`}
            {member.fullName && member.email ? ` · ${member.email}` : ""}
          </span>
        </span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="space-y-6 border-t border-border p-4">
          <AccessEditor perms={perms} onChange={setPerms} hiddenPages={hiddenPages} />
          <div className="flex flex-wrap gap-2">
            <button
              disabled={isPending || !dirty}
              onClick={() => run(() => updateStaffPermissions({ id: member.id, permissions: perms }), "Access saved.")}
              className={btnPrimary}
            >
              {isPending ? "Saving…" : dirty ? "Save access" : "Saved"}
            </button>
            {dirty && (
              <button onClick={() => setPerms(saved)} className={btnQuiet}>
                Undo changes
              </button>
            )}
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Account</p>
            <div className="flex gap-2">
              <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
              <button
                disabled={isPending || name === (member.fullName ?? "")}
                onClick={() => run(() => renameStaff({ id: member.id, fullName: name }), "Name saved.")}
                className={btnQuiet}
              >
                Save
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                disabled={isPending}
                onClick={() => {
                  const pw = tempPassword();
                  run(
                    () => resetStaffPassword({ id: member.id, password: pw }),
                    `New password for ${member.fullName || member.email}: ${pw}`,
                    false,
                  );
                }}
                className={btnQuiet}
              >
                <KeyRound className="size-4" /> New password
              </button>
              <button
                disabled={isPending}
                onClick={() =>
                  run(
                    () => setStaffPaused({ id: member.id, paused: !paused }),
                    paused ? "Access is back on." : "Paused. They can't sign in until you resume.",
                  )
                }
                className={btnQuiet}
              >
                {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
                {paused ? "Resume access" : "Pause access"}
              </button>
              <button
                disabled={isPending}
                onClick={() => {
                  if (window.confirm(`Remove ${member.fullName || member.email}? This deletes their login for good.`)) {
                    run(() => deleteStaff(member.id), "Account removed.");
                  }
                }}
                className={cn(btnQuiet, "text-red-600 hover:text-red-700")}
              >
                <Trash2 className="size-4" /> Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Presets, grouped switches and a live "what they'll see" preview. */
function AccessEditor({
  perms,
  onChange,
  hiddenPages,
}: {
  perms: Perms;
  onChange: (p: Perms) => void;
  hiddenPages: string[];
}) {
  const active = presetOf(perms);
  const impliedView = IMPLIES_VIEW.some((p) => perms[p]);
  const pages = visibleSections("staff", perms, hiddenPages).flatMap((s) => s.pages);

  const set = (p: StaffPermission, on: boolean) => {
    const next = { ...perms, [p]: on };
    if (on && IMPLIES_VIEW.includes(p)) next.view_inventory = true;
    onChange(next);
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-sm font-medium text-foreground">Start from</p>
        <div className="flex flex-wrap gap-2">
          {ROLE_PRESETS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onChange(fromPreset(r.perms))}
              title={r.hint}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm",
                active === r.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-foreground hover:bg-secondary",
              )}
            >
              {r.label}
            </button>
          ))}
          <span
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm",
              active === null ? "border-foreground/40 text-foreground" : "border-transparent text-muted-foreground",
            )}
          >
            Custom
          </span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {PERMISSION_GROUPS.map((g) => (
          <div key={g.title} className="rounded-xl border border-border p-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{g.title}</p>
            <ul className="space-y-3">
              {g.perms.map((p) => {
                const locked = p === "view_inventory" && impliedView;
                return (
                  <li key={p}>
                    <label className="flex cursor-pointer items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-foreground">{PERMISSION_META[p].label}</span>
                        <span className="block text-xs text-muted-foreground">
                          {locked ? "Included with selling or editing." : PERMISSION_META[p].hint}
                        </span>
                      </span>
                      <Switch
                        checked={perms[p] || locked}
                        disabled={locked}
                        onCheckedChange={(on) => set(p, on)}
                        className="mt-0.5"
                      />
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="rounded-xl bg-secondary/60 p-3">
        <p className="mb-2 text-xs font-medium text-foreground">They&rsquo;ll see {pages.length} pages</p>
        <div className="flex flex-wrap gap-1.5">
          {pages.map((p) => (
            <span key={p.id} className="rounded-full bg-background px-2.5 py-1 text-xs text-foreground">
              {p.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Owner switches whole pages off the menu for everyone (e.g. no deals). */
function MenuPages({ hiddenPages }: { hiddenPages: string[] }) {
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

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-display text-lg uppercase tracking-wide text-foreground">Menu pages</h2>
        <p className="text-sm text-muted-foreground">
          Not using something? Switch it off and it leaves the menu for everyone, you included. Nothing is deleted.
        </p>
      </div>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
        {HIDEABLE_PAGES.map((p) => {
          const Icon = p.icon;
          const on = !hidden.includes(p.id);
          return (
            <li key={p.id}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-3">
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground">{p.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{p.hint}</span>
                </span>
                <Switch checked={on} disabled={isPending} onCheckedChange={(v) => toggle(p.id, v)} />
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
