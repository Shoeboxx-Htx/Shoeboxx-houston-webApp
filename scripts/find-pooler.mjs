/**
 * Probe common Supabase Session-pooler regions to find the one that hosts this
 * project. The pooler routes by username `postgres.<ref>`, so connecting to the
 * wrong region fails auth fast; the right region authenticates.
 *
 *   REF=<ref> PW=<raw-password> node scripts/find-pooler.mjs
 */
import pg from "pg";

const REF = process.env.REF;
const PW = process.env.PW;
if (!REF || !PW) {
  console.error("set REF and PW");
  process.exit(1);
}

const regions = [
  "us-east-1", "us-east-2", "us-west-1", "us-west-2", "ca-central-1",
  "eu-west-1", "eu-west-2", "eu-west-3", "eu-central-1", "eu-central-2",
  "eu-north-1", "ap-southeast-1", "ap-southeast-2", "ap-south-1",
  "ap-northeast-1", "ap-northeast-2", "sa-east-1",
];
const prefixes = ["aws-0", "aws-1"];

const candidates = [];
for (const p of prefixes) for (const r of regions) {
  candidates.push(`${p}-${r}.pooler.supabase.com`);
}

async function tryHost(host) {
  const client = new pg.Client({
    host,
    port: 5432,
    user: `postgres.${REF}`,
    password: PW,
    database: "postgres",
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 6000,
    query_timeout: 6000,
  });
  try {
    await client.connect();
    await client.query("select 1");
    await client.end();
    return { host, ok: true };
  } catch (e) {
    try { await client.end(); } catch {}
    return { host, ok: false, err: e.message };
  }
}

console.log(`probing ${candidates.length} pooler hosts…`);
let found = null;
// Run in small batches to be gentle.
for (let i = 0; i < candidates.length && !found; i += 6) {
  const batch = candidates.slice(i, i + 6);
  const results = await Promise.all(batch.map(tryHost));
  for (const r of results) {
    if (r.ok) { found = r.host; break; }
  }
}

if (found) {
  console.log(`\n✓ FOUND: ${found}`);
} else {
  console.log("\n✗ no region authenticated — the password or ref may be off, or it's an uncommon region.");
  process.exit(1);
}
