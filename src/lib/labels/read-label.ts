import "server-only";
import { z } from "zod";
import { CATEGORIES } from "@/lib/constants";
import { askClaude, claudeConfigured } from "@/lib/labels/claude";

const labelSchema = z.object({
  found_label: z.boolean(),
  brand: z.string().nullable(),
  model: z.string().nullable(),
  colorway: z.string().nullable(),
  style_code: z.string().nullable(),
  size: z.string().nullable(),
  upc: z.string().nullable(),
  retail_price: z.number().nullable(),
  category: z.enum(CATEGORIES).nullable(),
  description: z.string().nullable(),
});
export type LabelRead = z.infer<typeof labelSchema>;

/** Read a box label / hang tag photo into listing fields + a description draft. */
export async function readBoxLabel(
  imageBase64: string,
  mediaType: "image/jpeg" | "image/png" | "image/webp",
): Promise<LabelRead | { error: string }> {
  if (!claudeConfigured()) {
    return { error: "Label scanning needs a Claude API key (ANTHROPIC_API_KEY) on the server." };
  }
  const ai = await askClaude({
    system:
      "You read sneaker box labels and clothing hang tags for a resale shop's listing form. Copy codes exactly as printed. " +
      "Use null for anything not visible — never guess a style code, size or UPC. The description is 2–3 plain sentences for " +
      "the product page (silhouette, colorway, materials, notable details); no hype words, no prices, no condition claims.",
    schema: labelSchema,
    maxTokens: 3000,
    effort: "low",
    content: [
      { type: "image", source: { type: "base64", media_type: mediaType, data: imageBase64 } },
      {
        type: "text",
        text: "Read this label. Brand, model name, colorway, style code (e.g. DZ5485-612), size (as printed, US if several), UPC/EAN digits, retail price if printed, category, and a short description draft.",
      },
    ],
  });
  if (!ai) return { error: "Couldn't read the label. Try a sharper, closer photo." };
  return {
    ...ai.data,
    style_code: ai.data.style_code?.trim().slice(0, 40) ?? null,
    upc: ai.data.upc?.replace(/\D/g, "").slice(0, 14) || null,
    size: ai.data.size?.trim().slice(0, 20) ?? null,
  };
}
