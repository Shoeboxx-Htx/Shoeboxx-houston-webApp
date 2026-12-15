import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Web Push to staff devices (the installed admin app, 0022). Off until these
 * env vars are set (generate once with `npx web-push generate-vapid-keys`):
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
 *   VAPID_SUBJECT (mailto:you@shop.com).
 * iPhone/iPad: only works once the admin is added to the Home Screen (iOS 16.4+).
 */
export function pushConfigured(): boolean {
  return !!(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() &&
    process.env.VAPID_PRIVATE_KEY?.trim() &&
    process.env.VAPID_SUBJECT?.trim()
  );
}

let configured = false;
function setup(): boolean {
  if (configured) return true;
  if (!pushConfigured()) return false;
  setVapidDetails(
    process.env.VAPID_SUBJECT!.trim(),
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.trim(),
    process.env.VAPID_PRIVATE_KEY!.trim(),
  );
  configured = true;
  return true;
}

export interface StaffNotice {
  title: string;
  body: string;
  /** Path to open when tapped, e.g. "/admin/orders". */
  url: string;
  /** Same tag replaces an earlier notification instead of stacking. */
  tag?: string;
}

/**
 * Notify every staff device whose owner can see orders (owner, or staff with
 * manage_orders). Never throws. Dead subscriptions are removed.
 */
export async function notifyStaff(n: StaffNotice): Promise<number> {
  if (!setup()) return 0;
  try {
    const admin = createSupabaseAdminClient();
    const { data: people } = await admin.from("profiles").select("id, role, permissions").in("role", ["owner", "staff"]);
    const allowed = (people ?? [])
      .filter((p) => {
        const perms = p.permissions as Record<string, boolean> | null;
        return p.role === "owner" || (perms?.manage_orders === true && perms?.paused !== true);
      })
      .map((p) => p.id);
    if (allowed.length === 0) return 0;
    const { data: subs } = await admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .in("user_id", allowed);
    if (!subs?.length) return 0;

    const payload = JSON.stringify(n);
    let sent = 0;
    await Promise.all(
      subs.map(async (s) => {
        try {
          await sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
            { TTL: 3600, urgency: "high", timeout: 8000 },
          );
          sent++;
          await admin.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", s.id);
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await admin.from("push_subscriptions").delete().eq("id", s.id);
          } else {
            console.warn("[push] send failed:", status ?? err);
          }
        }
      }),
    );
    return sent;
  } catch (err) {
    console.error("[push] notifyStaff failed:", err);
    return 0;
  }
}
