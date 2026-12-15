/**
 * Home page layout + link-only social posts (0062) against a real Postgres.
 * Same pattern as money-paths: throwaway rows, cleaned up afterwards.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";

const url = process.env.DATABASE_URL;
const codes: string[] = [];
let pool: pg.Pool;
let savedLayout: unknown;

beforeAll(async () => {
  if (!url) throw new Error("DATABASE_URL not set (see .env.local)");
  pool = new pg.Pool({
    connectionString: url,
    ssl: /@(localhost|127\.0\.0\.1)[:/]|host=\/tmp/.test(url) ? false : { rejectUnauthorized: false },
    max: 2,
  });
  savedLayout = (await pool.query("select layout from storefront_home where id = 1")).rows[0]?.layout ?? {};
});

afterAll(async () => {
  if (!pool) return;
  await pool.query("delete from story_posts where code = any($1)", [codes]);
  await pool.query("update storefront_home set layout = $1 where id = 1", [JSON.stringify(savedLayout)]);
  await pool.end();
});

async function as(role: "anon" | "authenticated", sql: string, params: unknown[] = []) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ role, sub: role === "anon" ? undefined : crypto.randomUUID() }),
    ]);
    await client.query(`set local role ${role}`);
    return await client.query(sql, params);
  } finally {
    await client.query("rollback");
    client.release();
  }
}

function code() {
  const c = `t${Math.random().toString(36).slice(2, 7)}`;
  codes.push(c);
  return c;
}

describe("storefront_home (0062)", () => {
  it("anyone reads the layout through the public view, nobody but staff reads or writes the table", async () => {
    await pool.query(`update storefront_home set layout = '{"personalize":"off"}' where id = 1`);
    const r = await as("anon", "select layout from storefront_home_public");
    expect(r.rows[0].layout.personalize).toBe("off");
    await expect(as("anon", "select * from storefront_home")).rejects.toThrow(/permission denied/i);
    // A signed-in customer is not staff: no rows.
    expect((await as("authenticated", "select * from storefront_home")).rows).toHaveLength(0);
    await expect(
      as("authenticated", `update storefront_home set layout = '{}' where id = 1`),
    ).rejects.toThrow(/permission denied/i);
  });

  it("only stores a JSON object", async () => {
    await expect(pool.query(`update storefront_home set layout = '[]' where id = 1`)).rejects.toThrow(/storefront_home_layout_object/);
  });
});

describe("link posts (0062)", () => {
  it("a link post may have no pairs; other posts still need one", async () => {
    await pool.query("insert into story_posts (code, template, target_path) values ($1, 'link', '/shop?brand=Nike,Jordan')", [code()]);
    await expect(
      pool.query("insert into story_posts (code, template, target_path) values ($1, 'single', '/shop')", [code()]),
    ).rejects.toThrow(/story_posts_sizes/);
  });

  it("links can't point off the site", async () => {
    await expect(
      pool.query("insert into story_posts (code, template, target_path) values ($1, 'link', '//evil.example')", [code()]),
    ).rejects.toThrow(/story_posts_target_path/);
  });
});
