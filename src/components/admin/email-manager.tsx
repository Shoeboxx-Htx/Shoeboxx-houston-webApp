"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Send, Plus, Trash2, ChevronDown, Upload } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  createList, deleteList, addMembers, importMembers, removeMember, sendCampaign,
} from "@/lib/actions/admin-email";
import type { EmailAdminData } from "@/lib/queries/admin";
import { useShopTime } from "@/components/shop-provider";

const field =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function EmailManager({
  data,
  hasPostalAddress,
}: {
  data: EmailAdminData;
  hasPostalAddress: boolean;
}) {
  const router = useRouter();
  const refresh = () => router.refresh();

  return (
    <div className="space-y-8">
      {!hasPostalAddress && (
        <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-900">
          <p className="font-medium">Add the shop&rsquo;s mailing address before sending</p>
          <p className="mt-1">
            US law (CAN-SPAM) requires a physical postal address in every marketing email. Fill in the store&rsquo;s address
            in{" "}
            <a href="/admin/settings" className="underline underline-offset-2">
              Settings
            </a>
            . Sending is blocked until then.
          </p>
        </div>
      )}
      <Compose data={data} onDone={refresh} />
      <History data={data} />
      <Lists data={data} onDone={refresh} />
    </div>
  );
}

function Compose({ data, onDone }: { data: EmailAdminData; onDone: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState("subscribers");

  const send = () =>
    startTransition(async () => {
      const res = await sendCampaign({ subject, body, audience });
      if (res.ok) { toast.success(res.message ?? "Sent."); setSubject(""); setBody(""); onDone(); }
      else toast.error(res.message ?? "Send failed.");
    });

  const audienceCount =
    audience === "subscribers" ? data.subscriberCount
    : audience === "customers" ? data.customerCount
    : data.lists.find((l) => `list:${l.id}` === audience)?.members.length ?? 0;

  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h2 className="mb-3 font-display text-sm uppercase tracking-widest text-foreground">
        Compose campaign
      </h2>
      <div className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">Audience</label>
          <select value={audience} onChange={(e) => setAudience(e.target.value)} className={field}>
            <option value="subscribers">Drop subscribers ({data.subscriberCount})</option>
            <option value="customers">Customers ({data.customerCount})</option>
            {data.lists.map((l) => (
              <option key={l.id} value={`list:${l.id}`}>{l.name} ({l.members.length})</option>
            ))}
          </select>
        </div>
        <input className={field} placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <textarea
          className={field}
          rows={6}
          placeholder={"Write your message…\n\nNew drop this Friday — pre-order now at shoeboxxhouston.com/drops"}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <div className="flex items-center gap-3">
          <button
            onClick={send}
            disabled={isPending || !subject || !body}
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            <Send className="size-4" /> {isPending ? "Sending…" : `Send to ${audienceCount}`}
          </button>
          <p className="text-xs text-muted-foreground">
            Until your domain is verified, delivery only works to your own inbox.
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          Every email includes an unsubscribe link.{" "}
          {data.suppressionCount > 0
            ? `${data.suppressionCount} ${data.suppressionCount === 1 ? "person has" : "people have"} unsubscribed and will be skipped automatically.`
            : "Anyone who unsubscribes is skipped automatically."}
        </p>
      </div>
    </section>
  );
}

function History({ data }: { data: EmailAdminData }) {
  const at = useShopTime();
  if (data.campaigns.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3 font-display text-sm uppercase tracking-widest text-foreground">Sent campaigns</h2>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="border-b border-border bg-secondary/40 text-left text-xs uppercase text-muted-foreground">
            <tr><th className="px-4 py-2 font-medium">Subject</th><th className="px-4 py-2 font-medium">Sent</th><th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 font-medium">Date</th></tr>
          </thead>
          <tbody>
            {data.campaigns.map((c) => (
              <tr key={c.id} className="border-b border-border/60 last:border-0">
                <td className="px-4 py-2 text-foreground">{c.subject}</td>
                <td className="px-4 py-2 tabular-nums text-muted-foreground">{c.sentCount}/{c.recipientCount}</td>
                <td className="px-4 py-2 capitalize text-muted-foreground">{c.status}</td>
                <td className="px-4 py-2 text-muted-foreground">{c.sentAt ? at(c.sentAt) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Lists({ data, onDone }: { data: EmailAdminData; onDone: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState("");

  const create = () =>
    startTransition(async () => {
      const res = await createList(name);
      if (res.ok) { toast.success("List created."); setName(""); onDone(); }
      else toast.error(res.message ?? "Failed.");
    });

  return (
    <section>
      <h2 className="mb-3 font-display text-sm uppercase tracking-widest text-foreground">Lists</h2>
      <div className="mb-4 flex gap-2">
        <input className={field} placeholder="New list name (e.g. VIP)" value={name} onChange={(e) => setName(e.target.value)} />
        <button onClick={create} disabled={isPending || !name} className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60">
          <Plus className="size-4" /> Create
        </button>
      </div>
      <div className="space-y-3">
        {data.lists.map((l) => (
          <ListCard key={l.id} list={l} onDone={onDone} />
        ))}
        {data.lists.length === 0 && (
          <p className="rounded-lg border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
            No lists yet. Create one and import your subscribers or customers.
          </p>
        )}
      </div>
    </section>
  );
}

function ListCard({ list, onDone }: { list: EmailAdminData["lists"][number]; onDone: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [emails, setEmails] = useState("");

  const act = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) { if (res.message) toast.success(res.message); setEmails(""); onDone(); }
      else toast.error(res.message ?? "Failed.");
    });

  return (
    <div className={cn("rounded-xl border border-border bg-card p-4", isPending && "opacity-60")}>
      <div className="flex items-center justify-between gap-3">
        <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 text-left">
          <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
          <span className="font-medium text-foreground">{list.name}</span>
          <span className="text-xs text-muted-foreground">({list.members.length})</span>
        </button>
        <button onClick={() => act(() => deleteList(list.id))} className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-red-500" title="Delete list">
          <Trash2 className="size-4" />
        </button>
      </div>

      {open && (
        <div className="mt-3 space-y-3 border-t border-border/60 pt-3">
          <div className="flex flex-wrap gap-2">
            <button onClick={() => act(() => importMembers(list.id, "subscribers"))} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs hover:bg-secondary">
              <Upload className="size-3.5" /> Import subscribers
            </button>
            <button onClick={() => act(() => importMembers(list.id, "customers"))} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs hover:bg-secondary">
              <Upload className="size-3.5" /> Import customers
            </button>
          </div>
          <div className="flex gap-2">
            <input className={field} placeholder="Add emails (comma or space separated)" value={emails} onChange={(e) => setEmails(e.target.value)} />
            <button onClick={() => act(() => addMembers(list.id, emails))} disabled={!emails} className="shrink-0 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-60">Add</button>
          </div>
          {list.members.length > 0 && (
            <ul className="max-h-48 space-y-1 overflow-y-auto">
              {list.members.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate text-muted-foreground">{m.email}</span>
                  <button onClick={() => act(() => removeMember(m.id))} className="shrink-0 text-xs text-muted-foreground hover:text-red-500">remove</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
