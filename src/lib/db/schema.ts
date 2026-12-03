/**
 * The schema is deliberately portable: timestamps are stored as UTC ISO-8601
 * text and booleans as integers. The exact same DDL runs on SQLite (local
 * development / tests) and on Postgres (Supabase).
 */
export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    telegram_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    username TEXT,
    role TEXT NOT NULL DEFAULT 'employee',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES employees(id),
    work_date TEXT NOT NULL,
    login_at TEXT NOT NULL,
    logout_at TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    break_seconds INTEGER NOT NULL DEFAULT 0,
    current_task_id TEXT,
    awaiting TEXT,
    awaiting_reminder_id TEXT,
    next_checkin_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES employees(id),
    session_id TEXT NOT NULL REFERENCES sessions(id),
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    progress INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    closed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS updates (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES employees(id),
    session_id TEXT NOT NULL REFERENCES sessions(id),
    task_id TEXT,
    type TEXT NOT NULL,
    message TEXT,
    progress INTEGER,
    source TEXT NOT NULL DEFAULT 'text',
    status TEXT NOT NULL DEFAULT 'answered',
    reminder_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS breaks (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES employees(id),
    session_id TEXT NOT NULL REFERENCES sessions(id),
    started_at TEXT NOT NULL,
    ended_at TEXT,
    seconds INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS reminders (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES employees(id),
    session_id TEXT NOT NULL REFERENCES sessions(id),
    due_at TEXT NOT NULL,
    sent_at TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    answered_at TEXT,
    telegram_message_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    employee_id TEXT REFERENCES employees(id),
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'dashboard',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_reminders_slot ON reminders (session_id, due_at)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_employee ON sessions (employee_id, work_date)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_status ON sessions (status)`,
  `CREATE INDEX IF NOT EXISTS idx_updates_session ON updates (session_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_updates_employee ON updates (employee_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_breaks_session ON breaks (session_id)`,
  `CREATE INDEX IF NOT EXISTS idx_notes_employee ON notes (employee_id, created_at)`,
];

/**
 * Column additions for databases created before the column existed.
 * Each statement runs in a try/catch that ignores "duplicate column"
 * errors, so it is idempotent on every boot.
 */
export const SCHEMA_MIGRATIONS: string[] = [
  `ALTER TABLE tasks ADD COLUMN project_id TEXT REFERENCES projects(id)`,
  `ALTER TABLE tasks ADD COLUMN pr_url TEXT`,
  `ALTER TABLE employees ADD COLUMN checkin_mode TEXT NOT NULL DEFAULT 'interval'`,
  `ALTER TABLE sessions ADD COLUMN current_project_id TEXT REFERENCES projects(id)`,
];
