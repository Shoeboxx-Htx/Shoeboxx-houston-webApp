"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireStaffPermission } from "@/lib/admin-guard";
import { getShopSettings } from "@/lib/shop-settings";
import { getPostalAddress } from "@/lib/email/unsubscribe";

/** Every action here needs the manage_email permission (owner implied). */
const requireAdmin = () => requireStaffPermission("manage_email");
import { sendCampaign as sendCampaignEmail } from "@/lib/email/resend";

type Result = { ok: boolean; message?: string };

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseEmails(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .map((e) => e.trim().toLowerCase())
        .filter((e) => emailRe.test(e)),
    ),
  ];
}

export async function createList(name: string): Promise<Result> {
  const parsed = z.string().trim().min(1).max(120).safeParse(name);
  if (!parsed.success) return { ok: false, message: "Enter a list name." };
  const supabase = await requireAdmin();
  const { error } = await supabase.from("email_lists").insert({ name: parsed.data });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/email");
  return { ok: true };
}

export async function deleteList(id: string): Promise<Result> {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "Invalid id." };
  const supabase = await requireAdmin();
  const { error } = await supabase.from("email_lists").delete().eq("id", parsed.data);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/email");
  return { ok: true };
}

export async function addMembers(listId: string, emailsText: string): Promise<Result> {
  const idOk = z.string().uuid().safeParse(listId);
  if (!idOk.success) return { ok: false, message: "Invalid list." };
  const emails = parseEmails(emailsText);
  if (emails.length === 0) return { ok: false, message: "No valid emails found." };
  const supabase = await requireAdmin();
  const { error } = await supabase
    .from("email_list_members")
    .upsert(
      emails.map((email) => ({ list_id: idOk.data, email })),
      { onConflict: "list_id,email", ignoreDuplicates: true },
    );
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/email");
  return { ok: true, message: `Added ${emails.length} email(s).` };
}

/** Import all drop subscribers or all customers into a list. */
export async function importMembers(
  listId: string,
  source: "subscribers" | "customers",
): Promise<Result> {
  const idOk = z.string().uuid().safeParse(listId);
  if (!idOk.success) return { ok: false, message: "Invalid list." };
  const supabase = await requireAdmin();

  let emails: string[] = [];
  if (source === "subscribers") {
    const { data } = await supabase.from("drop_subscribers").select("email");
    emails = (data ?? []).map((r) => r.email);
  } else {
    const { data } = await supabase.from("profiles").select("email").eq("role", "customer");
    emails = (data ?? []).map((r) => r.email).filter((e): e is string => !!e);
  }
  emails = [...new Set(emails.map((e) => e.toLowerCase()))];
  if (emails.length === 0) return { ok: false, message: "No emails to import." };

  const { error } = await supabase
    .from("email_list_members")
    .upsert(
      emails.map((email) => ({ list_id: idOk.data, email })),
      { onConflict: "list_id,email", ignoreDuplicates: true },
    );
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/email");
  return { ok: true, message: `Imported ${emails.length} ${source}.` };
}

export async function removeMember(memberId: string): Promise<Result> {
  const parsed = z.string().uuid().safeParse(memberId);
  if (!parsed.success) return { ok: false, message: "Invalid id." };
  const supabase = await requireAdmin();
  const { error } = await supabase.from("email_list_members").delete().eq("id", parsed.data);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/email");
  return { ok: true };
}

const campaignSchema = z.object({
  subject: z.string().trim().min(1, "Subject is required").max(200),
  body: z.string().trim().min(1, "Write a message").max(20000),
  audience: z.string().trim().min(1, "Pick an audience"),
});

export async function sendCampaign(input: unknown): Promise<Result> {
  const parsed = campaignSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { subject, body, audience } = parsed.data;
  const supabase = await requireAdmin();

  // CAN-SPAM: every marketing email must carry a physical postal address.
  const postalAddress = getPostalAddress(await getShopSettings());
  if (!postalAddress) {
    return {
      ok: false,
      message:
        "Add the store's address in Settings first. The law requires it in every marketing email.",
    };
  }

  // Resolve recipients.
  let recipients: string[] = [];
  if (audience === "subscribers") {
    const { data } = await supabase.from("drop_subscribers").select("email");
    recipients = (data ?? []).map((r) => r.email);
  } else if (audience === "customers") {
    const { data } = await supabase.from("profiles").select("email").eq("role", "customer");
    recipients = (data ?? []).map((r) => r.email).filter((e): e is string => !!e);
  } else if (audience.startsWith("list:")) {
    const listId = audience.slice(5);
    if (!z.string().uuid().safeParse(listId).success) {
      return { ok: false, message: "Invalid list." };
    }
    const { data } = await supabase.from("email_list_members").select("email").eq("list_id", listId);
    recipients = (data ?? []).map((r) => r.email);
  } else {
    return { ok: false, message: "Unknown audience." };
  }

  recipients = [...new Set(recipients.map((e) => e.toLowerCase()))];

  // Never email anyone who unsubscribed, whatever list they're on. If the
  // suppression list can't be read, don't send at all.
  const { data: suppressed, error: supErr } = await supabase
    .from("email_suppressions")
    .select("email");
  if (supErr) return { ok: false, message: "Couldn't check the unsubscribe list — nothing was sent." };
  const optedOut = new Set((suppressed ?? []).map((r) => r.email.toLowerCase()));
  const skipped = recipients.filter((e) => optedOut.has(e)).length;
  recipients = recipients.filter((e) => !optedOut.has(e));

  if (recipients.length === 0) {
    return {
      ok: false,
      message: skipped
        ? "Everyone in that audience has unsubscribed."
        : "That audience has no recipients.",
    };
  }

  const { sent, failed } = await sendCampaignEmail({ recipients, subject, body, postalAddress });

  await supabase.from("email_campaigns").insert({
    subject,
    body,
    audience,
    recipient_count: recipients.length,
    sent_count: sent,
    status: failed === 0 ? "sent" : sent === 0 ? "failed" : "partial",
    sent_at: new Date().toISOString(),
  });

  revalidatePath("/admin/email");
  if (sent === 0) {
    return {
      ok: false,
      message: `0 of ${recipients.length} sent. On the default sender, delivery only works to your own inbox until a domain is verified.`,
    };
  }
  return {
    ok: true,
    message: `Sent to ${sent} of ${recipients.length}.${skipped ? ` Skipped ${skipped} unsubscribed.` : ""}`,
  };
}
