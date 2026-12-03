import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { SCHEMA_MIGRATIONS, SCHEMA_STATEMENTS } from "./schema";

export type Row = Record<string, unknown>;
export type SqlDialect = "sqlite" | "postgres";

export interface SqlExecutor {
  dialect: SqlDialect;
  /** Human readable description used by the settings screen. */
  label: string;
  all<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T | null>;
  run(sql: string, params?: unknown[]): Promise<void>;
  close(): Promise<void>;
}

function normalizeSqliteValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "boolean") return value ? 1 : 0;
  return value;
}

async function createSqliteExecutor(file: string): Promise<SqlExecutor> {
  const { DatabaseSync } = await import("node:sqlite");
  const absolute = resolve(process.cwd(), file);
  mkdirSync(dirname(absolute), { recursive: true });
  const database = new DatabaseSync(absolute);

  database.exec("PRAGMA journal_mode = WAL");
  database.exec("PRAGMA foreign_keys = ON");
  database.exec("PRAGMA busy_timeout = 5000");
  for (const statement of SCHEMA_STATEMENTS) {
    database.exec(statement);
  }
  for (const statement of SCHEMA_MIGRATIONS) {
    try {
      database.exec(statement);
    } catch (error) {
      // Idempotent column adds: older databases already have the column.
      if (!/duplicate column/i.test(String(error))) throw error;
    }
  }

  return {
    dialect: "sqlite",
    label: `SQLite · ${file}`,
    async all<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
      const statement = database.prepare(sql);
      // node:sqlite accepts only null | number | bigint | string | Uint8Array.
      const values = params.map(normalizeSqliteValue) as Array<
        null | number | bigint | string | Uint8Array
      >;
      return statement.all(...values) as T[];
    },
    async get<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
      const statement = database.prepare(sql);
      const values = params.map(normalizeSqliteValue) as Array<
        null | number | bigint | string | Uint8Array
      >;
      const row = statement.get(...values);
      return (row as T | undefined) ?? null;
    },
    async run(sql: string, params: unknown[] = []): Promise<void> {
      const statement = database.prepare(sql);
      const values = params.map(normalizeSqliteValue) as Array<
        null | number | bigint | string | Uint8Array
      >;
      statement.run(...values);
    },
    async close() {
      database.close();
    },
  };
}

function toPostgresPlaceholders(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => `$${(index += 1)}`);
}

function sslFor(connectionString: string) {
  try {
    const url = new URL(connectionString);
    const host = url.hostname.toLowerCase();
    const local =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.endsWith(".local");
    if (local) return undefined;
    const sslmode = url.searchParams.get("sslmode");
    if (sslmode === "disable") return undefined;
    if (sslmode === "verify-full" || sslmode === "verify-ca") {
      return { rejectUnauthorized: true };
    }
    return { rejectUnauthorized: false };
  } catch {
    return { rejectUnauthorized: false };
  }
}

async function createPostgresExecutor(
  connectionString: string,
): Promise<SqlExecutor> {
  const { Pool } = await import("pg");
  const pool = new Pool({
    connectionString,
    ssl: sslFor(connectionString),
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
  });

  const run = async (sql: string, params: unknown[] = []) => {
    const client = await pool.connect();
    try {
      return await client.query(toPostgresPlaceholders(sql), params);
    } finally {
      client.release();
    }
  };

  for (const statement of SCHEMA_STATEMENTS) {
    await run(statement);
  }
  for (const statement of SCHEMA_MIGRATIONS) {
    try {
      await run(statement);
    } catch (error) {
      // Idempotent column adds: older databases already have the column.
      if (!/already exists|duplicate column/i.test(String(error))) throw error;
    }
  }

  return {
    dialect: "postgres",
    label: "Supabase / Postgres",
    async all<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
      const result = await run(sql, params);
      return result.rows as T[];
    },
    async get<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
      const result = await run(sql, params);
      return (result.rows[0] as T | undefined) ?? null;
    },
    async run(sql: string, params: unknown[] = []): Promise<void> {
      await run(sql, params);
    },
    async close() {
      await pool.end();
    },
  };
}

const globalForDb = globalThis as typeof globalThis & {
  __worktrackDb?: Promise<SqlExecutor>;
};

export function databaseUrl(): string | null {
  const url =
    process.env.DATABASE_URL?.trim() ||
    process.env.SUPABASE_DB_URL?.trim() ||
    process.env.POSTGRES_URL?.trim();
  return url ? url : null;
}

export async function db(): Promise<SqlExecutor> {
  if (!globalForDb.__worktrackDb) {
    const url = databaseUrl();
    globalForDb.__worktrackDb = url
      ? createPostgresExecutor(url)
      : createSqliteExecutor(process.env.SQLITE_PATH?.trim() || ".data/worktrack.db");
  }
  return globalForDb.__worktrackDb;
}

export function databaseLabel(): Promise<string> {
  return db().then((store) => store.label);
}
