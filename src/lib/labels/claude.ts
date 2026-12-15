import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

/**
 * Claude for box-label scanning in the admin. Optional: without
 * ANTHROPIC_API_KEY the "Scan box label" button says scanning is off.
 *
 * Model: Claude Opus 5.5 by default; set LABEL_MODEL=claude-sonnet-5-5 to
 * cut cost roughly in half. One scan is a single small request.
 */
export const DEFAULT_LABEL_MODEL = "claude-opus-5-5";

export function labelModel(): string {
  return process.env.LABEL_MODEL?.trim() || DEFAULT_LABEL_MODEL;
}

export function claudeConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY?.trim();
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY?.trim(), maxRetries: 2, timeout: 60_000 });
  return client;
}

export type ClaudeContent = Anthropic.Beta.BetaContentBlockParam[];

/**
 * One structured-output call: Claude answers in the shape of `schema`.
 * Returns null (never throws) when Claude isn't configured, refuses, or the
 * answer doesn't parse.
 */
export async function askClaude<S extends z.ZodType>(opts: {
  system: string;
  content: ClaudeContent;
  schema: S;
  maxTokens?: number;
  effort?: "low" | "medium" | "high";
}): Promise<{ data: z.infer<S>; model: string } | null> {
  if (!claudeConfigured()) return null;
  try {
    const res = await getClient().beta.messages.parse({
      model: labelModel(),
      max_tokens: opts.maxTokens ?? 8000,
      system: opts.system,
      messages: [{ role: "user", content: opts.content }],
      output_config: { format: betaZodOutputFormat(opts.schema), effort: opts.effort ?? "medium" },
      // If the main model declines, let the API retry on its default fallback.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
      console.warn(`[labels] Claude stopped: ${res.stop_reason}`);
      return null;
    }
    const parsed = res.parsed_output;
    if (parsed == null) return null;
    const checked = opts.schema.safeParse(parsed);
    if (!checked.success) return null;
    return { data: checked.data, model: res.model };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      console.error("[labels] ANTHROPIC_API_KEY was rejected");
    } else if (err instanceof Anthropic.RateLimitError) {
      console.error("[labels] Claude rate limited");
    } else if (err instanceof Anthropic.APIError) {
      console.error(`[labels] Claude API error ${err.status}:`, err.message);
    } else {
      console.error("[labels] Claude call failed:", err);
    }
    return null;
  }
}
