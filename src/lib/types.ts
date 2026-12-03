export type EmployeeRole = "employee" | "admin";

/** How often the bot asks this employee for check-ins. */
export type CheckinMode = "interval" | "halves";

export interface Employee {
  id: string;
  telegram_id: string;
  name: string;
  username: string | null;
  role: EmployeeRole;
  active: boolean;
  checkin_mode: CheckinMode;
  created_at: string;
}

export interface Project {
  id: string;
  name: string;
  active: boolean;
  created_at: string;
}

export type SessionStatus = "active" | "on_break" | "ended";

export interface WorkSession {
  id: string;
  employee_id: string;
  work_date: string;
  login_at: string;
  logout_at: string | null;
  status: SessionStatus;
  break_seconds: number;
  current_task_id: string | null;
  awaiting: string | null;
  awaiting_reminder_id: string | null;
  next_checkin_at: string | null;
  current_project_id: string | null;
  created_at: string;
}

export type TaskStatus = "active" | "completed" | "switched" | "closed";

export interface WorkTask {
  id: string;
  employee_id: string;
  session_id: string;
  title: string;
  status: TaskStatus;
  progress: number | null;
  project_id: string | null;
  pr_url: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
}

export type UpdateType =
  | "work"
  | "task_start"
  | "progress"
  | "continue"
  | "switch"
  | "blocker"
  | "note"
  | "break"
  | "resume"
  | "end"
  | "missing";

export type UpdateSource = "text" | "voice" | "system";

export type UpdateStatus = "answered" | "missing";

export interface WorkUpdate {
  id: string;
  employee_id: string;
  session_id: string;
  task_id: string | null;
  type: UpdateType;
  message: string | null;
  progress: number | null;
  source: UpdateSource;
  status: UpdateStatus;
  reminder_id: string | null;
  created_at: string;
}

export interface WorkBreak {
  id: string;
  employee_id: string;
  session_id: string;
  started_at: string;
  ended_at: string | null;
  seconds: number;
}

export type ReminderStatus =
  | "pending"
  | "sent"
  | "answered"
  | "missing"
  | "skipped"
  | "failed";

export interface Reminder {
  id: string;
  employee_id: string;
  session_id: string;
  due_at: string;
  sent_at: string | null;
  status: ReminderStatus;
  answered_at: string | null;
  telegram_message_id: string | null;
  created_at: string;
}

export interface AppSettings {
  reminderIntervalMinutes: number;
  graceMinutes: number;
  workStart: string;
  workEnd: string;
  remindersEnabled: boolean;
  timezone: string;
}

/** What the bot is waiting for from a given employee. */
export type AwaitingInput = "task_start" | "progress" | "switch" | "blocker" | "note" | null;

export type NoteSource = "dashboard" | "bot";

export interface WorkNote {
  id: string;
  employee_id: string | null;
  title: string;
  content: string;
  source: NoteSource;
  created_at: string;
  updated_at: string;
}

/** A note joined with its author's display name (null for admin notes). */
export interface NoteWithAuthor extends WorkNote {
  employee_name: string | null;
}
