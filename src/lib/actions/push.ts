"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/admin-guard";
import { notifyStaff, pushConfigured } from "@/lib/push";

type Result = { ok: boolean; message?: string };

const subSchema = z.object({
  endpoint: z.string().url().startsWith("https://").max(1000),
  p256dh: z.string().min(10).max(200),
  auth: z.string().min(8).max(100),
  userAgent: z.string().max(300).optional(),
});

/** Save this staff device for Web Push order alerts (RLS: own rows, staff). */
export async function savePushSubscription(input: z.input<typeof subSchema>): Promise<Result> {
  const parsed = subSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "This browser returned an invalid subscription." };
  const supabase = await requireAdmin();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Not signed in." };
  // Same device re-subscribing: replace its row.
  await supabase.from("push_subscriptions").delete().eq("endpoint", parsed.data.endpoint);
  const { error } = await supabase.from("push_subscriptions").insert({
    user_id: user.id,
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.p256dh,
    auth: parsed.data.auth,
    user_agent: parsed.data.userAgent ?? null,
  });
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}

export async function removePushSubscription(endpoint: string): Promise<Result> {
  const e = z.string().url().max(1000).safeParse(endpoint);
  if (!e.success) return { ok: false };
  const supabase = await requireAdmin();
  await supabase.from("push_subscriptions").delete().eq("endpoint", e.data);
  return { ok: true };
}

export async function sendTestPush(): Promise<Result> {
  await requireAdmin();
  if (!pushConfigured()) return { ok: false, message: "Push isn't configured on the server." };
  const n = await notifyStaff({ title: "Test alert", body: "Order alerts are working on this device.", url: "/admin/orders", tag: "test" });
  return n > 0 ? { ok: true, message: `Sent to ${n} device${n === 1 ? "" : "s"}.` } : { ok: false, message: "No devices received it." };
}
