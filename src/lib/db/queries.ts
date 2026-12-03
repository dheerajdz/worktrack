import { randomUUID } from "node:crypto";
import { db, type Row } from "./executor";
import { toIso } from "../time";
import type {
  AwaitingInput,
  CheckinMode,
  Employee,
  EmployeeRole,
  NoteSource,
  NoteWithAuthor,
  Project,
  Reminder,
  ReminderStatus,
  SessionStatus,
  TaskStatus,
  UpdateSource,
  UpdateStatus,
  UpdateType,
  WorkBreak,
  WorkNote,
  WorkSession,
  WorkTask,
  WorkUpdate,
} from "../types";

export function newId(): string {
  return randomUUID();
}

function text(value: unknown): string {
  return typeof value === "string" ? value : String(value ?? "");
}

function nullableText(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function numberValue(value: unknown, fallback = 0): number {
  if (value === null || value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mapEmployee(row: Row): Employee {
  return {
    id: text(row.id),
    telegram_id: text(row.telegram_id),
    name: text(row.name),
    username: nullableText(row.username),
    role: (text(row.role) as EmployeeRole) || "employee",
    active: numberValue(row.active, 1) === 1,
    checkin_mode: (text(row.checkin_mode) as CheckinMode) || "interval",
    created_at: toIso(row.created_at) ?? text(row.created_at),
  };
}

function mapSession(row: Row): WorkSession {
  return {
    id: text(row.id),
    employee_id: text(row.employee_id),
    work_date: text(row.work_date),
    login_at: toIso(row.login_at) ?? text(row.login_at),
    logout_at: toIso(row.logout_at),
    status: text(row.status) as SessionStatus,
    break_seconds: numberValue(row.break_seconds),
    current_task_id: nullableText(row.current_task_id),
    awaiting: nullableText(row.awaiting),
    awaiting_reminder_id: nullableText(row.awaiting_reminder_id),
    next_checkin_at: toIso(row.next_checkin_at),
    current_project_id: nullableText(row.current_project_id),
    created_at: toIso(row.created_at) ?? text(row.created_at),
  };
}

function mapTask(row: Row): WorkTask {
  return {
    id: text(row.id),
    employee_id: text(row.employee_id),
    session_id: text(row.session_id),
    title: text(row.title),
    status: text(row.status) as TaskStatus,
    progress: nullableNumber(row.progress),
    project_id: nullableText(row.project_id),
    pr_url: nullableText(row.pr_url),
    created_at: toIso(row.created_at) ?? text(row.created_at),
    updated_at: toIso(row.updated_at) ?? text(row.updated_at),
    closed_at: toIso(row.closed_at),
  };
}

function mapUpdate(row: Row): WorkUpdate {
  return {
    id: text(row.id),
    employee_id: text(row.employee_id),
    session_id: text(row.session_id),
    task_id: nullableText(row.task_id),
    type: text(row.type) as UpdateType,
    message: nullableText(row.message),
    progress: nullableNumber(row.progress),
    source: (text(row.source) as UpdateSource) || "text",
    status: (text(row.status) as UpdateStatus) || "answered",
    reminder_id: nullableText(row.reminder_id),
    created_at: toIso(row.created_at) ?? text(row.created_at),
  };
}

function mapBreak(row: Row): WorkBreak {
  return {
    id: text(row.id),
    employee_id: text(row.employee_id),
    session_id: text(row.session_id),
    started_at: toIso(row.started_at) ?? text(row.started_at),
    ended_at: toIso(row.ended_at),
    seconds: numberValue(row.seconds),
  };
}

function mapReminder(row: Row): Reminder {
  return {
    id: text(row.id),
    employee_id: text(row.employee_id),
    session_id: text(row.session_id),
    due_at: toIso(row.due_at) ?? text(row.due_at),
    sent_at: toIso(row.sent_at),
    status: text(row.status) as ReminderStatus,
    answered_at: toIso(row.answered_at),
    telegram_message_id: nullableText(row.telegram_message_id),
    created_at: toIso(row.created_at) ?? text(row.created_at),
  };
}

/* ------------------------------------------------------------------ */
/* Employees                                                          */
/* ------------------------------------------------------------------ */

export async function upsertTelegramEmployee(input: {
  telegramId: string;
  name: string;
  username?: string | null;
}): Promise<Employee> {
  const store = await db();
  const existing = await store.get(
    "SELECT * FROM employees WHERE telegram_id = ?",
    [input.telegramId],
  );
  if (existing) {
    const name = input.name || text(existing.name);
    const username = input.username ?? null;
    if (name !== text(existing.name) || username !== nullableText(existing.username)) {
      await store.run("UPDATE employees SET name = ?, username = ? WHERE id = ?", [
        name,
        username,
        text(existing.id),
      ]);
      return mapEmployee({ ...existing, name, username });
    }
    return mapEmployee(existing);
  }
  const employee: Employee = {
    id: newId(),
    telegram_id: input.telegramId,
    name: input.name || `Employee ${input.telegramId.slice(-4)}`,
    username: input.username ?? null,
    role: "employee",
    active: true,
    checkin_mode: "interval",
    created_at: new Date().toISOString(),
  };
  await store.run(
    `INSERT INTO employees (id, telegram_id, name, username, role, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      employee.id,
      employee.telegram_id,
      employee.name,
      employee.username,
      employee.role,
      1,
      employee.created_at,
    ],
  );
  return employee;
}

export async function listEmployees(): Promise<Employee[]> {
  const store = await db();
  const rows = await store.all("SELECT * FROM employees ORDER BY name ASC");
  return rows.map(mapEmployee);
}

export async function getEmployee(id: string): Promise<Employee | null> {
  const store = await db();
  const row = await store.get("SELECT * FROM employees WHERE id = ?", [id]);
  return row ? mapEmployee(row) : null;
}

export async function getEmployeeByTelegramId(
  telegramId: string,
): Promise<Employee | null> {
  const store = await db();
  const row = await store.get("SELECT * FROM employees WHERE telegram_id = ?", [
    telegramId,
  ]);
  return row ? mapEmployee(row) : null;
}

export async function setEmployeeActive(
  id: string,
  active: boolean,
): Promise<void> {
  const store = await db();
  await store.run("UPDATE employees SET active = ? WHERE id = ?", [
    active ? 1 : 0,
    id,
  ]);
}

/* ------------------------------------------------------------------ */
/* Sessions                                                           */
/* ------------------------------------------------------------------ */

export async function getOpenSession(
  employeeId: string,
): Promise<WorkSession | null> {
  const store = await db();
  const row = await store.get(
    `SELECT * FROM sessions
     WHERE employee_id = ? AND status IN ('active', 'on_break')
     ORDER BY login_at DESC LIMIT 1`,
    [employeeId],
  );
  return row ? mapSession(row) : null;
}

export async function getOpenSessions(): Promise<WorkSession[]> {
  const store = await db();
  const rows = await store.all(
    `SELECT * FROM sessions WHERE status IN ('active', 'on_break')
     ORDER BY login_at ASC`,
  );
  return rows.map(mapSession);
}

export async function getSession(id: string): Promise<WorkSession | null> {
  const store = await db();
  const row = await store.get("SELECT * FROM sessions WHERE id = ?", [id]);
  return row ? mapSession(row) : null;
}

export async function createSession(input: {
  employeeId: string;
  loginAt: string;
  workDate: string;
  nextCheckinAt: string | null;
  awaiting?: AwaitingInput;
}): Promise<WorkSession> {
  const store = await db();
  const session: WorkSession = {
    id: newId(),
    employee_id: input.employeeId,
    work_date: input.workDate,
    login_at: input.loginAt,
    logout_at: null,
    status: "active",
    break_seconds: 0,
    current_task_id: null,
    awaiting: input.awaiting ?? null,
    awaiting_reminder_id: null,
    next_checkin_at: input.nextCheckinAt,
    current_project_id: null,
    created_at: input.loginAt,
  };
  await store.run(
    `INSERT INTO sessions
      (id, employee_id, work_date, login_at, logout_at, status, break_seconds,
       current_task_id, awaiting, awaiting_reminder_id, next_checkin_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      session.id,
      session.employee_id,
      session.work_date,
      session.login_at,
      null,
      session.status,
      session.break_seconds,
      null,
      session.awaiting,
      null,
      session.next_checkin_at,
      session.created_at,
    ],
  );
  return session;
}

export type SessionPatch = Partial<{
  status: SessionStatus;
  logout_at: string | null;
  break_seconds: number;
  current_task_id: string | null;
  awaiting: AwaitingInput;
  awaiting_reminder_id: string | null;
  next_checkin_at: string | null;
}>;

export async function updateSession(
  id: string,
  patch: SessionPatch,
): Promise<void> {
  const entries = Object.entries(patch);
  if (entries.length === 0) return;
  const store = await db();
  const assignments = entries.map(([key]) => `${key} = ?`).join(", ");
  const values = entries.map(([, value]) => value ?? null);
  await store.run(`UPDATE sessions SET ${assignments} WHERE id = ?`, [
    ...values,
    id,
  ]);
}

export async function getSessionsBetween(
  startDateKey: string,
  endDateKey: string,
): Promise<WorkSession[]> {
  const store = await db();
  const rows = await store.all(
    `SELECT * FROM sessions WHERE work_date >= ? AND work_date <= ?
     ORDER BY login_at ASC`,
    [startDateKey, endDateKey],
  );
  return rows.map(mapSession);
}

export async function getSessionsForEmployee(
  employeeId: string,
  limit = 30,
): Promise<WorkSession[]> {
  const store = await db();
  const rows = await store.all(
    `SELECT * FROM sessions WHERE employee_id = ?
     ORDER BY login_at DESC LIMIT ?`,
    [employeeId, limit],
  );
  return rows.map(mapSession);
}

/* ------------------------------------------------------------------ */
/* Tasks                                                              */
/* ------------------------------------------------------------------ */

export async function createTask(input: {
  employeeId: string;
  sessionId: string;
  title: string;
  projectId?: string | null;
}): Promise<WorkTask> {
  const store = await db();
  const at = new Date().toISOString();
  const task: WorkTask = {
    id: newId(),
    employee_id: input.employeeId,
    session_id: input.sessionId,
    title: input.title,
    status: "active",
    progress: 0,
    project_id: input.projectId ?? null,
    pr_url: null,
    created_at: at,
    updated_at: at,
    closed_at: null,
  };
  await store.run(
    `INSERT INTO tasks (id, employee_id, session_id, title, status, progress, project_id, pr_url, created_at, updated_at, closed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      task.id,
      task.employee_id,
      task.session_id,
      task.title,
      task.status,
      0,
      task.project_id,
      null,
      at,
      at,
      null,
    ],
  );
  return task;
}

export async function getTask(id: string): Promise<WorkTask | null> {
  const store = await db();
  const row = await store.get("SELECT * FROM tasks WHERE id = ?", [id]);
  return row ? mapTask(row) : null;
}

export async function closeTask(
  id: string,
  status: TaskStatus,
): Promise<void> {
  const store = await db();
  const at = new Date().toISOString();
  await store.run(
    "UPDATE tasks SET status = ?, updated_at = ?, closed_at = ? WHERE id = ?",
    [status, at, at, id],
  );
}

export async function setTaskProgress(
  id: string,
  progress: number,
): Promise<void> {
  const store = await db();
  await store.run(
    "UPDATE tasks SET progress = ?, updated_at = ? WHERE id = ?",
    [progress, new Date().toISOString(), id],
  );
}

export async function getTasksByIds(ids: string[]): Promise<WorkTask[]> {
  if (ids.length === 0) return [];
  const store = await db();
  const placeholders = ids.map(() => "?").join(", ");
  const rows = await store.all(
    `SELECT * FROM tasks WHERE id IN (${placeholders})`,
    ids,
  );
  return rows.map(mapTask);
}

export async function getTasksForSession(sessionId: string): Promise<WorkTask[]> {
  const store = await db();
  const rows = await store.all(
    "SELECT * FROM tasks WHERE session_id = ? ORDER BY created_at ASC",
    [sessionId],
  );
  return rows.map(mapTask);
}

export async function getTasksForSessions(
  sessionIds: string[],
): Promise<WorkTask[]> {
  if (sessionIds.length === 0) return [];
  const store = await db();
  const placeholders = sessionIds.map(() => "?").join(", ");
  const rows = await store.all(
    `SELECT * FROM tasks WHERE session_id IN (${placeholders}) ORDER BY created_at ASC`,
    sessionIds,
  );
  return rows.map(mapTask);
}

/* ------------------------------------------------------------------ */
/* Updates                                                            */
/* ------------------------------------------------------------------ */

export async function addUpdate(input: {
  employeeId: string;
  sessionId: string;
  taskId?: string | null;
  type: UpdateType;
  message?: string | null;
  progress?: number | null;
  source?: UpdateSource;
  status?: UpdateStatus;
  reminderId?: string | null;
  createdAt?: string;
}): Promise<WorkUpdate> {
  const store = await db();
  const update: WorkUpdate = {
    id: newId(),
    employee_id: input.employeeId,
    session_id: input.sessionId,
    task_id: input.taskId ?? null,
    type: input.type,
    message: input.message ?? null,
    progress: input.progress ?? null,
    source: input.source ?? "text",
    status: input.status ?? "answered",
    reminder_id: input.reminderId ?? null,
    created_at: input.createdAt ?? new Date().toISOString(),
  };
  await store.run(
    `INSERT INTO updates
      (id, employee_id, session_id, task_id, type, message, progress, source, status, reminder_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      update.id,
      update.employee_id,
      update.session_id,
      update.task_id,
      update.type,
      update.message,
      update.progress,
      update.source,
      update.status,
      update.reminder_id,
      update.created_at,
    ],
  );
  return update;
}

export async function getUpdatesBetween(
  startIso: string,
  endIso: string,
): Promise<WorkUpdate[]> {
  const store = await db();
  const rows = await store.all(
    `SELECT * FROM updates WHERE created_at >= ? AND created_at < ?
     ORDER BY created_at ASC`,
    [startIso, endIso],
  );
  return rows.map(mapUpdate);
}

export async function getUpdatesForEmployee(
  employeeId: string,
  limit = 60,
): Promise<WorkUpdate[]> {
  const store = await db();
  const rows = await store.all(
    `SELECT * FROM updates WHERE employee_id = ?
     ORDER BY created_at DESC LIMIT ?`,
    [employeeId, limit],
  );
  return rows.map(mapUpdate);
}

export async function getUpdatesForSession(
  sessionId: string,
): Promise<WorkUpdate[]> {
  const store = await db();
  const rows = await store.all(
    "SELECT * FROM updates WHERE session_id = ? ORDER BY created_at ASC",
    [sessionId],
  );
  return rows.map(mapUpdate);
}

export async function getUpdatesForSessions(
  sessionIds: string[],
): Promise<WorkUpdate[]> {
  if (sessionIds.length === 0) return [];
  const store = await db();
  const placeholders = sessionIds.map(() => "?").join(", ");
  const rows = await store.all(
    `SELECT * FROM updates WHERE session_id IN (${placeholders})
     ORDER BY created_at ASC`,
    sessionIds,
  );
  return rows.map(mapUpdate);
}

/* ------------------------------------------------------------------ */
/* Breaks                                                             */
/* ------------------------------------------------------------------ */

export async function startBreak(input: {
  employeeId: string;
  sessionId: string;
  startedAt: string;
}): Promise<WorkBreak> {
  const store = await db();
  const record: WorkBreak = {
    id: newId(),
    employee_id: input.employeeId,
    session_id: input.sessionId,
    started_at: input.startedAt,
    ended_at: null,
    seconds: 0,
  };
  await store.run(
    `INSERT INTO breaks (id, employee_id, session_id, started_at, ended_at, seconds)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [record.id, record.employee_id, record.session_id, record.started_at, null, 0],
  );
  return record;
}

export async function getOpenBreak(
  sessionId: string,
): Promise<WorkBreak | null> {
  const store = await db();
  const row = await store.get(
    "SELECT * FROM breaks WHERE session_id = ? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1",
    [sessionId],
  );
  return row ? mapBreak(row) : null;
}

export async function endBreak(
  id: string,
  endedAt: string,
): Promise<WorkBreak | null> {
  const store = await db();
  const row = await store.get("SELECT * FROM breaks WHERE id = ?", [id]);
  if (!row) return null;
  const record = mapBreak(row);
  const seconds = Math.max(
    0,
    Math.round((new Date(endedAt).getTime() - new Date(record.started_at).getTime()) / 1000),
  );
  await store.run("UPDATE breaks SET ended_at = ?, seconds = ? WHERE id = ?", [
    endedAt,
    seconds,
    id,
  ]);
  return { ...record, ended_at: endedAt, seconds };
}

export async function getBreaksBetween(
  startIso: string,
  endIso: string,
): Promise<WorkBreak[]> {
  const store = await db();
  const rows = await store.all(
    `SELECT * FROM breaks WHERE started_at >= ? AND started_at < ?
     ORDER BY started_at ASC`,
    [startIso, endIso],
  );
  return rows.map(mapBreak);
}

export async function getBreaksForSession(
  sessionId: string,
): Promise<WorkBreak[]> {
  const store = await db();
  const rows = await store.all(
    "SELECT * FROM breaks WHERE session_id = ? ORDER BY started_at ASC",
    [sessionId],
  );
  return rows.map(mapBreak);
}

export async function getBreaksForSessions(
  sessionIds: string[],
): Promise<WorkBreak[]> {
  if (sessionIds.length === 0) return [];
  const store = await db();
  const placeholders = sessionIds.map(() => "?").join(", ");
  const rows = await store.all(
    `SELECT * FROM breaks WHERE session_id IN (${placeholders})
     ORDER BY started_at ASC`,
    sessionIds,
  );
  return rows.map(mapBreak);
}

/* ------------------------------------------------------------------ */
/* Reminders                                                          */
/* ------------------------------------------------------------------ */

export async function getReminder(id: string): Promise<Reminder | null> {
  const store = await db();
  const row = await store.get("SELECT * FROM reminders WHERE id = ?", [id]);
  return row ? mapReminder(row) : null;
}

/**
 * Inserts the reminder for a check-in slot unless it already exists.
 * The (session_id, due_at) unique index makes restarts idempotent: a reminder
 * that was already created before a crash is never sent a second time.
 */
export async function createReminderIfAbsent(input: {
  employeeId: string;
  sessionId: string;
  dueAt: string;
}): Promise<{ created: boolean; reminder: Reminder }> {
  const store = await db();
  const existing = await store.get(
    "SELECT * FROM reminders WHERE session_id = ? AND due_at = ?",
    [input.sessionId, input.dueAt],
  );
  if (existing) return { created: false, reminder: mapReminder(existing) };

  const reminder: Reminder = {
    id: newId(),
    employee_id: input.employeeId,
    session_id: input.sessionId,
    due_at: input.dueAt,
    sent_at: null,
    status: "pending",
    answered_at: null,
    telegram_message_id: null,
    created_at: new Date().toISOString(),
  };
  await store.run(
    `INSERT INTO reminders
      (id, employee_id, session_id, due_at, sent_at, status, answered_at, telegram_message_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (session_id, due_at) DO NOTHING`,
    [
      reminder.id,
      reminder.employee_id,
      reminder.session_id,
      reminder.due_at,
      null,
      reminder.status,
      null,
      null,
      reminder.created_at,
    ],
  );

  const saved = await store.get(
    "SELECT * FROM reminders WHERE session_id = ? AND due_at = ?",
    [input.sessionId, input.dueAt],
  );
  if (!saved) return { created: false, reminder };
  const mapped = mapReminder(saved);
  return { created: mapped.id === reminder.id, reminder: mapped };
}

export async function setReminderStatus(
  id: string,
  status: ReminderStatus,
  options: { at?: string | null; messageId?: string | null } = {},
): Promise<void> {
  const store = await db();
  const at = options.at ?? new Date().toISOString();
  if (status === "sent") {
    await store.run(
      "UPDATE reminders SET status = ?, sent_at = ?, telegram_message_id = ? WHERE id = ?",
      [status, at, options.messageId ?? null, id],
    );
    return;
  }
  if (status === "answered") {
    await store.run(
      "UPDATE reminders SET status = ?, answered_at = ? WHERE id = ?",
      [status, at, id],
    );
    return;
  }
  await store.run("UPDATE reminders SET status = ? WHERE id = ?", [status, id]);
}

/**
 * Remove a reminder row entirely. Used when a check-in send fails
 * transiently: deleting the slot lets the next scheduler tick recreate
 * and resend it, instead of the dedupe check treating the slot as done.
 */
export async function deleteReminder(id: string): Promise<void> {
  const store = await db();
  await store.run("DELETE FROM reminders WHERE id = ?", [id]);
}

/** Reminders that were delivered and are still waiting for an answer. */
export async function getOutstandingReminders(
  sessionId: string,
): Promise<Reminder[]> {
  const store = await db();
  const rows = await store.all(
    `SELECT * FROM reminders WHERE session_id = ? AND status = 'sent'
     ORDER BY due_at ASC`,
    [sessionId],
  );
  return rows.map(mapReminder);
}

export async function skipOutstandingReminders(
  sessionId: string,
  at: string,
): Promise<void> {
  const store = await db();
  await store.run(
    `UPDATE reminders SET status = 'skipped', answered_at = ?
     WHERE session_id = ? AND status IN ('sent', 'pending')`,
    [at, sessionId],
  );
}

export async function getSentRemindersDueBefore(
  cutoffIso: string,
): Promise<Array<Reminder & { session_status: SessionStatus }>> {
  const store = await db();
  const rows = await store.all(
    `SELECT r.*, s.status AS session_status
     FROM reminders r
     JOIN sessions s ON s.id = r.session_id
     WHERE r.status = 'sent' AND COALESCE(r.sent_at, r.due_at) <= ? AND s.status = 'active'
     ORDER BY r.due_at ASC`,
    [cutoffIso],
  );
  return rows.map((row) => ({
    ...mapReminder(row),
    session_status: text(row.session_status) as SessionStatus,
  }));
}

export async function getRemindersForSession(
  sessionId: string,
): Promise<Reminder[]> {
  const store = await db();
  const rows = await store.all(
    "SELECT * FROM reminders WHERE session_id = ? ORDER BY due_at ASC",
    [sessionId],
  );
  return rows.map(mapReminder);
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

function mapNote(row: Row): NoteWithAuthor {
  return {
    id: text(row.id),
    employee_id: nullableText(row.employee_id),
    title: text(row.title),
    content: text(row.content),
    source: (text(row.source) as NoteSource) || "dashboard",
    created_at: toIso(row.created_at) ?? text(row.created_at),
    updated_at: toIso(row.updated_at) ?? text(row.updated_at),
    employee_name: nullableText(row.employee_name),
  };
}

const NOTE_SELECT = `SELECT notes.*, employees.name AS employee_name
  FROM notes LEFT JOIN employees ON employees.id = notes.employee_id`;

export async function createNote(input: {
  employeeId?: string | null;
  title: string;
  content: string;
  source: NoteSource;
}): Promise<WorkNote> {
  const store = await db();
  const at = new Date().toISOString();
  const id = newId();
  await store.run(
    `INSERT INTO notes (id, employee_id, title, content, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, input.employeeId ?? null, input.title, input.content, input.source, at, at],
  );
  return {
    id,
    employee_id: input.employeeId ?? null,
    title: input.title,
    content: input.content,
    source: input.source,
    created_at: at,
    updated_at: at,
  };
}

export async function listNotes(limit = 200): Promise<NoteWithAuthor[]> {
  const store = await db();
  const rows = await store.all(
    `${NOTE_SELECT} ORDER BY notes.updated_at DESC LIMIT ?`,
    [limit],
  );
  return rows.map(mapNote);
}

export async function getNote(id: string): Promise<NoteWithAuthor | null> {
  const store = await db();
  const row = await store.get(`${NOTE_SELECT} WHERE notes.id = ?`, [id]);
  return row ? mapNote(row) : null;
}

export async function updateNote(
  id: string,
  input: { title: string; content: string },
): Promise<void> {
  const store = await db();
  await store.run(
    "UPDATE notes SET title = ?, content = ?, updated_at = ? WHERE id = ?",
    [input.title, input.content, new Date().toISOString(), id],
  );
}

export async function deleteNote(id: string): Promise<void> {
  const store = await db();
  await store.run("DELETE FROM notes WHERE id = ?", [id]);
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

function mapProject(row: Row): Project {
  return {
    id: text(row.id),
    name: text(row.name),
    active: numberValue(row.active, 1) === 1,
    created_at: toIso(row.created_at) ?? text(row.created_at),
  };
}

export async function listProjects(activeOnly = false): Promise<Project[]> {
  const store = await db();
  const rows = await store.all(
    activeOnly
      ? "SELECT * FROM projects WHERE active = 1 ORDER BY name ASC"
      : "SELECT * FROM projects ORDER BY active DESC, name ASC",
  );
  return rows.map(mapProject);
}

export async function getProject(id: string): Promise<Project | null> {
  const store = await db();
  const row = await store.get("SELECT * FROM projects WHERE id = ?", [id]);
  return row ? mapProject(row) : null;
}

export async function createProject(name: string): Promise<Project> {
  const store = await db();
  const at = new Date().toISOString();
  const project: Project = { id: newId(), name, active: true, created_at: at };
  await store.run(
    "INSERT INTO projects (id, name, active, created_at) VALUES (?, ?, 1, ?)",
    [project.id, project.name, at],
  );
  return project;
}

export async function setProjectActive(
  id: string,
  active: boolean,
): Promise<void> {
  const store = await db();
  await store.run("UPDATE projects SET active = ? WHERE id = ?", [
    active ? 1 : 0,
    id,
  ]);
}

export async function setSessionProject(
  sessionId: string,
  projectId: string | null,
): Promise<void> {
  const store = await db();
  await store.run("UPDATE sessions SET current_project_id = ? WHERE id = ?", [
    projectId,
    sessionId,
  ]);
}

export async function setTaskPr(id: string, prUrl: string): Promise<void> {
  const store = await db();
  await store.run("UPDATE tasks SET pr_url = ?, updated_at = ? WHERE id = ?", [
    prUrl,
    new Date().toISOString(),
    id,
  ]);
}

export async function setEmployeeCheckinMode(
  id: string,
  mode: CheckinMode,
): Promise<void> {
  const store = await db();
  await store.run("UPDATE employees SET checkin_mode = ? WHERE id = ?", [
    mode,
    id,
  ]);
}
