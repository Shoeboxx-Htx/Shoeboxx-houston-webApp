"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PRODUCT_IMAGES_BUCKET } from "@/lib/constants";

const EXT = z.enum(["png", "jpg", "jpeg", "webp", "avif"]);

// NOTE: a "use server" file may only export async functions — keep this type
// local (non-exported) so it doesn't become a disallowed module export.
type SignedUpload =
  | { ok: true; path: string; token: string }
  | { ok: false; error: string };

/**
 * Issue a one-time signed upload URL so the browser can push an image straight
 * to Supabase Storage — never through a serverless function (keeps us under
 * Vercel's 4.5MB body limit). Admin-gated; the token authorizes a single path.
 */
export async function createSignedUpload(input: {
  ext: string;
  folder?: "products" | "units";
}): Promise<SignedUpload> {
  // Issuing tokens uses the service role (bypasses Storage policies), and
  // customers can sign in too — so require staff explicitly.
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: "Not authorized." };
  }

  const parsedExt = EXT.safeParse(input.ext.toLowerCase());
  if (!parsedExt.success) return { ok: false, error: "Unsupported file type." };

  const folder = input.folder === "units" ? "units" : "products";
  const path = `${folder}/${crypto.randomUUID()}.${parsedExt.data}`;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .createSignedUploadUrl(path);

  if (error || !data) {
    return { ok: false, error: "Could not prepare upload." };
  }
  return { ok: true, path: data.path, token: data.token };
}
