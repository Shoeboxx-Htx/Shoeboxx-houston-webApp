"use server";

import { createHash, randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { INQUIRY_PHOTOS_BUCKET } from "@/lib/constants";

type Result = { ok: true; path: string; token: string } | { ok: false; error: string };

/** Per-visitor cap on photo upload slots (the public form allows 6 per offer). */
const LIMIT_PER_HOUR = 30;

/** Hashed so raw visitor IPs are never stored. */
async function visitorKey(): Promise<string> {
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip")?.trim() ||
    "unknown";
  return createHash("sha256").update(`inquiry-photo:${ip}`).digest("hex").slice(0, 32);
}

/**
 * Issue a one-time signed upload slot for ONE seller photo on the public
 * Sell/Trade form. The browser uploads the (already resized, metadata-free)
 * JPEG straight to the private bucket. Rate-limited per visitor.
 */
export async function createInquiryPhotoUpload(): Promise<Result> {
  const admin = createSupabaseAdminClient();
  const key = await visitorKey();
  const since = new Date(Date.now() - 3600_000).toISOString();

  const { count, error: countErr } = await admin
    .from("rate_limit_events")
    .select("id", { count: "exact", head: true })
    .eq("kind", "inquiry_photo")
    .eq("key", key)
    .gte("created_at", since);
  if (countErr) return { ok: false, error: "Photo upload is unavailable right now." };
  if ((count ?? 0) >= LIMIT_PER_HOUR) {
    return { ok: false, error: "Too many photo uploads — please try again in an hour." };
  }

  await admin.from("rate_limit_events").insert({ kind: "inquiry_photo", key });
  // Opportunistic cleanup of day-old throttle rows.
  await admin
    .from("rate_limit_events")
    .delete()
    .lt("created_at", new Date(Date.now() - 86_400_000).toISOString());

  const path = `inquiries/${randomUUID()}.jpg`;
  const { data, error } = await admin.storage
    .from(INQUIRY_PHOTOS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) return { ok: false, error: "Could not prepare the upload. Try again." };
  return { ok: true, path: data.path, token: data.token };
}
