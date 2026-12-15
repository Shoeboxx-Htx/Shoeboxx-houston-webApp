"use server";

import { z } from "zod";
import { requireStaffPermission } from "@/lib/admin-guard";
import { readBoxLabel, type LabelRead } from "@/lib/labels/read-label";
import { allowPerHour } from "@/lib/rate-limit";

type Fail = { ok: false; message: string };

const labelInput = z.object({
  // A downscaled JPEG from the browser (well under the 1 MB action limit).
  data: z.string().min(100).max(900_000).regex(/^[A-Za-z0-9+/=]+$/),
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
});

/** Box label / hang tag photo -> brand, model, style code, size, UPC, description draft. */
export async function readLabelAction(input: unknown): Promise<({ ok: true } & LabelRead) | Fail> {
  const parsed = labelInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "That photo couldn't be read. Try again." };
  await requireStaffPermission("manage_inventory");
  if (!(await allowPerHour("label_scan", 120))) return { ok: false, message: "Too many scans — try again soon." };
  const res = await readBoxLabel(parsed.data.data, parsed.data.mediaType);
  if ("error" in res) return { ok: false, message: res.error };
  return { ok: true, ...res };
}
