/**
 * Verify the security posture + race safety over the REST API, as the anon role
 * (exactly what the storefront hits). Reads keys from .env.local.
 *
 *   node scripts/verify-db.mjs
 *
 * Checks: (1) drafts never appear publicly, (2) public unit view never leaks
 * cost_basis/sold_price, (3) anon cannot read base units, (4) anon cannot call
 * reserve_unit / mark_unit_sold_instore, (5) concurrent reserve_unit (as the
 * server does it) yields exactly one winner, (6) re-reserve fails.
 * Leaves the seed pristine (releases the test unit).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  readFileSync(join(root, ".env.local"), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);
const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY;

async function rest(path, { key = ANON, method = "GET", body, prefer } = {}) {
  const res = await fetch(`${URL}/rest/v1/${path}`, {
    method,
    headers: {
      // Keys go on `apikey` only: the new sb_publishable_/sb_secret_ keys
      // aren't JWTs and must not be sent as a Bearer token (legacy keys work
      // this way too).
      apikey: key,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

// 1) Drafts never appear in the public products view.
{
  const { json } = await rest("products_public?select=slug,status");
  const drafts = Array.isArray(json) ? json.filter((p) => p.status === "draft") : [];
  check(
    "public products exclude drafts",
    Array.isArray(json) && drafts.length === 0,
    `${Array.isArray(json) ? json.length : "?"} public products, ${drafts.length} drafts`,
  );
}

// 2) Public unit view never projects cost_basis or sold_price.
{
  const { json } = await rest("units_public?select=*&limit=1");
  const row = Array.isArray(json) ? json[0] : null;
  const keys = row ? Object.keys(row) : [];
  check(
    "units_public hides cost_basis + sold_price",
    row && !keys.includes("cost_basis") && !keys.includes("sold_price"),
    `keys: ${keys.join(",")}`,
  );
}

// 3) anon cannot read base units at all (RLS deny-by-default).
{
  const { status, json } = await rest("units?select=id,cost_basis&limit=1");
  const leaked = Array.isArray(json) && json.length > 0;
  check(
    "anon cannot read base units.cost_basis",
    !leaked,
    `status ${status}, rows ${Array.isArray(json) ? json.length : "n/a"}`,
  );
}

// 4 + 5) Reservation race: two concurrent reserves -> exactly one winner.
let testUnitId = null;
{
  const { json } = await rest(
    "units_public?select=id,product_id,status&status=eq.available&limit=1",
  );
  testUnitId = Array.isArray(json) && json[0] ? json[0].id : null;
  if (!testUnitId) {
    check("found an available unit to race", false);
  } else {
    // The public must NOT be able to hold units directly (0007).
    const anonTry = await rest("rpc/reserve_unit", {
      method: "POST",
      body: { p_unit_id: testUnitId, p_minutes: 15 },
    });
    check(
      "anon cannot call reserve_unit",
      anonTry.json !== true,
      `status ${anonTry.status}`,
    );
    // Same for marking units sold (anon has no grant at all).
    const anonSold = await rest("rpc/mark_unit_sold_instore", {
      method: "POST",
      body: { p_unit_id: testUnitId },
    });
    check(
      "anon cannot call mark_unit_sold_instore",
      anonSold.json !== true,
      `status ${anonSold.status}`,
    );

    // The checkout action reserves via service_role; race it that way.
    const call = () =>
      rest("rpc/reserve_unit", {
        key: SERVICE,
        method: "POST",
        body: { p_unit_id: testUnitId, p_minutes: 15 },
      });
    const [a, b] = await Promise.all([call(), call()]);
    const wins = [a.json, b.json].filter((r) => r === true).length;
    check(
      "concurrent reserve_unit -> exactly one winner (no oversell)",
      wins === 1,
      `results: ${JSON.stringify([a.json, b.json])}`,
    );

    const { json: again } = await rest("rpc/reserve_unit", {
      key: SERVICE,
      method: "POST",
      body: { p_unit_id: testUnitId, p_minutes: 15 },
    });
    check("re-reserving an already-reserved unit fails", again === false, `got ${JSON.stringify(again)}`);
  }
}

// Cleanup: release the test unit back to available (service role bypasses RLS).
if (testUnitId) {
  await rest(`units?id=eq.${testUnitId}`, {
    key: SERVICE,
    method: "PATCH",
    body: { status: "available", reserved_until: null },
    prefer: "return=minimal",
  });
  console.log("• test unit released back to available");
}

console.log(failures === 0 ? "\n✓ ALL CHECKS PASSED" : `\n✗ ${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
