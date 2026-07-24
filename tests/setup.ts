import { readFileSync } from "node:fs";
import { join } from "node:path";

// Load .env.local into process.env for integration tests (DATABASE_URL etc.).
try {
  const raw = readFileSync(join(process.cwd(), ".env.local"), "utf8");
  for (const line of raw.split("\n")) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    const key = line.slice(0, i).trim();
    const val = line.slice(i + 1).trim();
    if (!(key in process.env)) process.env[key] = val;
  }
} catch {
  // no .env.local — tests that need it will skip/fail explicitly
}
