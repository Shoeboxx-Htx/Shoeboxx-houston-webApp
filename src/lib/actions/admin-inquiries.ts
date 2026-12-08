"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireStaffPermission } from "@/lib/admin-guard";

type Result = { ok: boolean; message?: string };

/** Staff with manage_inquiries (owner implied). RLS also requires is_staff(). */
const requireInquiryAccess = () => requireStaffPermission("manage_inquiries");

function refresh() {
  // The layout renders the nav badge, so refresh the whole admin tree.
  revalidatePath("/admin", "layout");
}

export async function setInquiryHandled(id: string, handled: boolean): Promise<Result> {
  const parsed = z
    .object({ id: z.string().uuid(), handled: z.boolean() })
    .safeParse({ id, handled });
  if (!parsed.success) return { ok: false, message: "Invalid input." };
  const supabase = await requireInquiryAccess();
  const { error } = await supabase
    .from("inquiries")
    .update({ handled: parsed.data.handled })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true };
}

export async function deleteInquiry(id: string): Promise<Result> {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "Invalid id." };
  const supabase = await requireInquiryAccess();
  const { error } = await supabase.from("inquiries").delete().eq("id", parsed.data);
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true };
}
