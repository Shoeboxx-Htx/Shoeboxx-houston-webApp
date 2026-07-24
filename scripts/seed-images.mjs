/**
 * DEMO ONLY — download a few open-license (Unsplash) sneaker photos and upload
 * them to the product-images bucket at the paths the seed references. These are
 * generic stand-ins so the storefront demos with imagery; the owner replaces
 * them with real photos from the admin. Safe to re-run (upsert).
 *
 *   node scripts/seed-images.mjs
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);

const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const MAP = {
  "seed/aj1-chicago.jpg": "1608231387042-66d1773070a5",
  "seed/aj1-chicago-2.jpg": "1600185365483-26d7a4cc7519",
  "seed/dunk-panda.jpg": "1600269452121-4f2416e55c28",
  "seed/travis-mocha.jpg": "1460353581641-37baddab0fa2",
  "seed/samba.jpg": "1595950653106-6c9ebd614d3a",
  "seed/af1-white.jpg": "1549298916-b41d501d3772",
  "seed/aj11-cherry.jpg": "1542291026-7eec264c27ff",
};

let ok = 0;
for (const [path, id] of Object.entries(MAP)) {
  const url = `https://images.unsplash.com/photo-${id}?w=1000&h=1000&fit=crop&q=80&fm=jpg`;
  const res = await fetch(url);
  if (!res.ok) {
    console.error(`✗ fetch ${id}: ${res.status}`);
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const { error } = await admin.storage
    .from("product-images")
    .upload(path, buf, { contentType: "image/jpeg", upsert: true });
  if (error) {
    console.error(`✗ upload ${path}: ${error.message}`);
    continue;
  }
  console.log(`✓ ${path} (${(buf.length / 1024).toFixed(0)} KB)`);
  ok++;
}
console.log(`\n${ok}/${Object.keys(MAP).length} images uploaded`);
process.exit(ok === Object.keys(MAP).length ? 0 : 1);
