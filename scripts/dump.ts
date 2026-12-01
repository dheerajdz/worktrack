/**
 * One-time data export: dumps every table to a JSON file that
 * /api/admin/import can ingest on another deployment.
 *
 *   npx tsx scripts/dump.ts [outfile]     (default: dump.json)
 */
import { writeFileSync } from "node:fs";
import { db } from "../src/lib/db/executor";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // Optional file.
  }
}

const TABLES = [
  "employees",
  "sessions",
  "tasks",
  "updates",
  "breaks",
  "reminders",
  "settings",
] as const;

async function main() {
  const store = await db();
  const dump: Record<string, unknown[]> = {};
  for (const table of TABLES) {
    dump[table] = await store.all(`SELECT * FROM ${table}`);
    console.log(`${table}: ${dump[table].length} rows`);
  }
  const out = process.argv[2] ?? "dump.json";
  writeFileSync(out, JSON.stringify(dump));
  console.log(`✓ wrote ${out}`);
  await store.close();
}

main().catch((error) => {
  console.error("Dump failed:", error);
  process.exit(1);
});
