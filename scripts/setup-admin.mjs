/**
 * One-time Supabase setup for the admin:
 *   1) Create the public `product-images` Storage bucket (idempotent).
 *   2) Create/ensure an admin auth user (auth is admin-only; no public signup).
 *
 *   ADMIN_EMAIL=you@example.com [ADMIN_PASSWORD=...] node scripts/setup-admin.mjs
 *
 * If ADMIN_PASSWORD is omitted a strong one is generated and printed once.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(join(process.cwd(), ".env.local"), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);

const supabase = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
);

const email = process.env.ADMIN_EMAIL || env.ADMIN_EMAIL;
if (!email) {
  console.error("Set ADMIN_EMAIL (the owner's login email).");
  process.exit(1);
}
const password =
  process.env.ADMIN_PASSWORD || randomBytes(9).toString("base64url") + "A1!";

// 1) Storage bucket
{
  const { error } = await supabase.storage.createBucket("product-images", {
    public: true,
    fileSizeLimit: "10MB",
    allowedMimeTypes: ["image/png", "image/jpeg", "image/webp", "image/avif"],
  });
  if (error && !/already exists/i.test(error.message)) {
    console.error("✗ bucket:", error.message);
    process.exit(1);
  }
  console.log(`✓ storage bucket 'product-images' ready`);
}

// 2) Admin user (+ owner profile)
{
  let userId = null;
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) {
    if (/already been registered|already exists/i.test(error.message)) {
      console.log(`• admin user ${email} already exists (password unchanged)`);
      // Resolve the existing user's id.
      const { data: list } = await supabase.auth.admin.listUsers({ perPage: 1000 });
      userId = list?.users.find((u) => u.email === email)?.id ?? null;
    } else {
      console.error("✗ admin user:", error.message);
      process.exit(1);
    }
  } else {
    userId = data.user.id;
    console.log(`✓ admin user created: ${email}`);
    console.log(`  password: ${password}`);
    console.log(`  (save this and change it after first login)`);
  }

  // Ensure this user is an OWNER (full permissions).
  if (userId) {
    const { error: pErr } = await supabase
      .from("profiles")
      .upsert({ id: userId, email, role: "owner", permissions: {} }, { onConflict: "id" });
    if (pErr) console.error("✗ owner profile:", pErr.message);
    else console.log(`✓ owner profile set for ${email}`);
  } else {
    console.error("✗ could not resolve user id to set owner profile");
  }
}
