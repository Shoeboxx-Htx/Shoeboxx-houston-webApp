"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireStaffPermission } from "@/lib/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { INQUIRY_PHOTOS_BUCKET } from "@/lib/constants";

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
  const { data: row } = await supabase
    .from("inquiries")
    .select("photos")
    .eq("id", parsed.data)
    .maybeSingle();
  const { error } = await supabase.from("inquiries").delete().eq("id", parsed.data);
  if (error) return { ok: false, message: error.message };

  // Delete the seller's photos too (private bucket; best-effort).
  if (row?.photos?.length) {
    const { error: rmErr } = await createSupabaseAdminClient()
      .storage.from(INQUIRY_PHOTOS_BUCKET)
      .remove(row.photos);
    if (rmErr) console.error("[inquiries] photo cleanup failed:", rmErr.message);
  }
  refresh();
  return { ok: true };
}
