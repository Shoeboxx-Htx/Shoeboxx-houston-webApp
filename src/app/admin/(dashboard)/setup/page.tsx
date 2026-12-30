import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CheckCircle2, CircleAlert, CircleDashed, Info } from "lucide-react";
import { getMyProfile, isOwner } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { shopFromRow } from "@/lib/shop";
import { runSetupCheck, type CheckStatus } from "@/lib/setup-check";
import { TestEmailButton } from "@/components/admin/settings/test-email-button";

export const dynamic = "force-dynamic";

const LOOK: Record<CheckStatus, { icon: typeof Info; className: string; label: string }> = {
  ok: { icon: CheckCircle2, className: "text-green-700", label: "Ready" },
  todo: { icon: CircleAlert, className: "text-red-600", label: "Needs fixing" },
  note: { icon: Info, className: "text-amber-600", label: "Good to know" },
  off: { icon: CircleDashed, className: "text-muted-foreground", label: "Not set up" },
};

/** Owner only: is the live site wired up? Never shows a key. */
export default async function SetupPage() {
  const profile = await getMyProfile();
  if (!isOwner(profile)) redirect("/admin");

  const supabase = await createSupabaseServerClient();
  const [{ data }, h] = await Promise.all([
    supabase.from("shop_settings").select("*").eq("id", 1).maybeSingle(),
    headers(),
  ]);
  const shop = shopFromRow(data as Record<string, unknown> | null);
  const groups = await runSetupCheck(shop, h.get("x-forwarded-host") ?? h.get("host"));
  const todo = groups.flatMap((g) => g.items).filter((i) => i.status === "todo").length;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Setup check</h1>
        <p className="text-sm text-muted-foreground">
          {todo === 0 ? "Nothing needs fixing." : `${todo} ${todo === 1 ? "thing needs" : "things need"} fixing.`} Checked
          just now. Reload to check again.
        </p>
      </div>
      {groups.map((g) => (
        <section key={g.title} className="space-y-2">
          <h2 className="text-sm font-medium text-foreground">{g.title}</h2>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {g.items.map((i) => {
              const { icon: Icon, className, label } = LOOK[i.status];
              return (
                <li key={i.title} className="flex gap-3 px-4 py-3">
                  <Icon className={`mt-0.5 size-5 shrink-0 ${className}`} aria-label={label} />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium text-foreground">{i.title}</p>
                    <p className="break-words text-muted-foreground">{i.detail}</p>
                    {i.link &&
                      (i.link.href.startsWith("/") ? (
                        <Link href={i.link.href} className="mt-1 inline-block text-foreground underline underline-offset-2">
                          {i.link.label}
                        </Link>
                      ) : (
                        <a
                          href={i.link.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-block text-foreground underline underline-offset-2"
                        >
                          {i.link.label}
                        </a>
                      ))}
                  </div>
                </li>
              );
            })}
          </ul>
          {g.title === "Email" && <TestEmailButton to={profile!.email} />}
        </section>
      ))}
    </div>
  );
}
