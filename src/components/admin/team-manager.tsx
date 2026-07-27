"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { UserPlus, Trash2, Shield } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  STAFF_PERMISSIONS,
  PERMISSION_LABELS,
  type StaffPermission,
} from "@/lib/constants";
import { createStaff, updateStaffPermissions, deleteStaff } from "@/lib/actions/admin-team";
import type { StaffMember } from "@/lib/queries/admin";

const field =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function emptyPerms(): Record<StaffPermission, boolean> {
  return Object.fromEntries(STAFF_PERMISSIONS.map((p) => [p, false])) as Record<
    StaffPermission,
    boolean
  >;
}

export function TeamManager({
  staff,
  currentUserId,
}: {
  staff: StaffMember[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);

  return (
    <div className="space-y-4">
      {!adding && (
        <button
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          <UserPlus className="size-4" /> Add staff account
        </button>
      )}

      {adding && (
        <AddStaffForm onClose={() => setAdding(false)} onDone={() => { setAdding(false); router.refresh(); }} />
      )}

      <div className="space-y-3">
        {staff.map((m) => (
          <StaffCard
            key={m.id}
            member={m}
            isSelf={m.id === currentUserId}
            onDone={() => router.refresh()}
          />
        ))}
      </div>
    </div>
  );
}

function AddStaffForm({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [perms, setPerms] = useState<Record<StaffPermission, boolean>>(emptyPerms());

  const save = () =>
    startTransition(async () => {
      const res = await createStaff({ email, password, fullName: fullName || undefined, permissions: perms });
      if (res.ok) {
        toast.success(`Staff account created for ${email}.`);
        onDone();
      } else toast.error(res.message ?? "Could not create account.");
    });

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h2 className="mb-3 font-display text-sm uppercase tracking-widest text-foreground">
        New staff account
      </h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <input className={field} placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className={field} placeholder="Full name (optional)" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <input className={field} placeholder="Temp password" type="text" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <PermGrid perms={perms} onChange={setPerms} />
      <div className="mt-4 flex gap-2">
        <button onClick={save} disabled={isPending} className="rounded-md bg-primary px-5 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60">
          {isPending ? "Creating…" : "Create account"}
        </button>
        <button onClick={onClose} className="rounded-md border border-border px-5 py-2 text-sm">Cancel</button>
      </div>
    </div>
  );
}

function StaffCard({ member, isSelf, onDone }: { member: StaffMember; isSelf: boolean; onDone: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [perms, setPerms] = useState<Record<StaffPermission, boolean>>({
    ...emptyPerms(),
    ...(member.permissions as Record<StaffPermission, boolean>),
  });
  const isOwner = member.role === "owner";

  const savePerms = () =>
    startTransition(async () => {
      const res = await updateStaffPermissions({ id: member.id, permissions: perms });
      if (res.ok) toast.success("Permissions updated.");
      else toast.error(res.message ?? "Update failed.");
    });

  const remove = () =>
    startTransition(async () => {
      const res = await deleteStaff(member.id);
      if (res.ok) { toast.success("Account removed."); onDone(); }
      else toast.error(res.message ?? "Delete failed.");
    });

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium text-foreground">{member.email}</span>
            <span className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
              isOwner ? "bg-gold/20 text-[var(--gold-deep)]" : "bg-secondary text-muted-foreground",
            )}>
              {isOwner && <Shield className="size-3" />}
              {member.role}
            </span>
            {isSelf && <span className="text-xs text-muted-foreground">(you)</span>}
          </div>
          {member.fullName && <p className="text-xs text-muted-foreground">{member.fullName}</p>}
        </div>
        {!isOwner && (
          <button onClick={remove} disabled={isPending} className="shrink-0 rounded p-2 text-muted-foreground hover:bg-secondary hover:text-red-500" title="Remove account">
            <Trash2 className="size-4" />
          </button>
        )}
      </div>

      {isOwner ? (
        <p className="mt-3 text-xs text-muted-foreground">Owner — full access to everything.</p>
      ) : (
        <>
          <PermGrid perms={perms} onChange={setPerms} />
          <button onClick={savePerms} disabled={isPending} className="mt-3 rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60">
            {isPending ? "Saving…" : "Save permissions"}
          </button>
        </>
      )}
    </div>
  );
}

function PermGrid({
  perms,
  onChange,
}: {
  perms: Record<StaffPermission, boolean>;
  onChange: (p: Record<StaffPermission, boolean>) => void;
}) {
  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      {STAFF_PERMISSIONS.map((p) => (
        <label key={p} className="flex cursor-pointer items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!perms[p]}
            onChange={(e) => onChange({ ...perms, [p]: e.target.checked })}
            className="mt-0.5 size-4 accent-[var(--gold-deep)]"
          />
          <span className="text-foreground">{PERMISSION_LABELS[p]}</span>
        </label>
      ))}
    </div>
  );
}
