/**
 * Applies the portable schema to whichever database is configured.
 *
 *   npm run db:push
 *
 * With DATABASE_URL (Supabase Postgres) it creates the tables in that project.
 * Without it, the local SQLite file is created at SQLITE_PATH.
 */
import { databaseUrl, db } from "../src/lib/db/executor";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // Optional file.
  }
}

async function main() {
  const url = databaseUrl();
  if (!url) {
    console.log(
      "DATABASE_URL is empty — using the local SQLite fallback. Copy .env.example to .env and add your Supabase connection string for production use.",
    );
  }
  const store = await db();
  console.log(`✓ Schema is ready on ${store.label}`);
  console.log(
    "Tables: employees, sessions, tasks, updates, breaks, reminders, settings",
  );
  await store.close();
}

main().catch((error) => {
  console.error("Schema migration failed:", error);
  process.exit(1);
});
