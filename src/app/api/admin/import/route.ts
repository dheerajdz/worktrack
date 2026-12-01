import { NextResponse } from "next/server";
import { db } from "@/lib/db/executor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * One-time data import for migrating a local database into a hosted
 * deployment. Disabled unless IMPORT_KEY is set; callers must send the
 * same value in the x-import-key header. Rows that already exist (same
 * primary key) are skipped, so the endpoint is safe to re-run.
 */
const TABLES = [
  "employees",
  "sessions",
  "tasks",
  "updates",
  "breaks",
  "reminders",
  "settings",
] as const;

const IDENT_RE = /^[a-z_]+$/;

export async function POST(request: Request) {
  const key = process.env.IMPORT_KEY?.trim();
  if (!key) {
    return NextResponse.json(
      { error: "Import disabled — set IMPORT_KEY on the server first." },
      { status: 503 },
    );
  }
  if (request.headers.get("x-import-key") !== key) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Expected JSON body" }, { status: 400 });
  }

  const store = await db();
  const inserted: Record<string, number> = {};
  const skipped: Record<string, number> = {};

  for (const table of TABLES) {
    const rows = body[table];
    if (!Array.isArray(rows)) continue;
    const pk = table === "settings" ? "key" : "id";
    let ok = 0;
    let dup = 0;
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const record = row as Record<string, unknown>;
      const keys = Object.keys(record).filter((k) => IDENT_RE.test(k));
      if (!keys.includes(pk) || record[pk] === undefined) continue;
      const exists = await store.get(
        `SELECT ${pk} FROM ${table} WHERE ${pk} = ?`,
        [record[pk]],
      );
      if (exists) {
        dup += 1;
        continue;
      }
      await store.run(
        `INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`,
        keys.map((k) => record[k]),
      );
      ok += 1;
    }
    inserted[table] = ok;
    skipped[table] = dup;
  }

  return NextResponse.json({ ok: true, inserted, skipped });
}
