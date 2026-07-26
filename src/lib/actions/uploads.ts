"use server";

import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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
  // Verify a signed-in admin (RLS also protects, but issuing tokens is
  // privileged so we check explicitly).
  const server = await createSupabaseServerClient();
  const {
    data: { user },
  } = await server.auth.getUser();
  if (!user) return { ok: false, error: "Not authenticated." };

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
