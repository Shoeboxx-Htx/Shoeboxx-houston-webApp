/** Copy-paste tolerance in src/lib/env.ts (no DB needed). */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const saved = { ...process.env };

async function loadEnv() {
  vi.resetModules(); // env.ts captures NEXT_PUBLIC_* at import time
  return import("@/lib/env");
}

describe("env normalization", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = " sb_publishable_abc \n";
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("reduces a pasted Supabase API path to the origin and trims keys", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = " https://abcd.supabase.co/rest/v1/ ";
    const { getPublicEnv } = await loadEnv();
    const env = getPublicEnv();
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe("https://abcd.supabase.co");
    expect(env.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe("sb_publishable_abc");
  });

  it("strips a trailing slash from the site URL", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://abcd.supabase.co";
    process.env.NEXT_PUBLIC_SITE_URL = "https://shoeboxx.vercel.app/";
    const { getSiteUrl } = await loadEnv();
    expect(getSiteUrl()).toBe("https://shoeboxx.vercel.app");
  });

  it("still rejects a value that isn't a URL", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "abcd.supabase.co";
    const { getPublicEnv } = await loadEnv();
    expect(() => getPublicEnv()).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });
});
