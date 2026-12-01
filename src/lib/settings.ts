import { db } from "./db/executor";
import { TIME_ZONE } from "./time";
import type { AppSettings } from "./types";

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : fallback;
}

/** Read at call time so scripts that load .env afterwards still see it. */
export function defaultSettings(): AppSettings {
  return {
    reminderIntervalMinutes: positiveInt(
      process.env.REMINDER_INTERVAL_MINUTES,
      30,
    ),
    graceMinutes: positiveInt(process.env.REMINDER_GRACE_MINUTES, 10),
    workStart: process.env.WORK_START?.trim() || "09:00",
    workEnd: process.env.WORK_END?.trim() || "18:00",
    remindersEnabled:
      (process.env.REMINDERS_ENABLED ?? "true").toLowerCase() !== "false",
    timezone: process.env.APP_TIMEZONE?.trim() || TIME_ZONE,
  };
}

const KEYS = {
  reminderIntervalMinutes: "reminder_interval_minutes",
  graceMinutes: "grace_minutes",
  workStart: "work_start",
  workEnd: "work_end",
  remindersEnabled: "reminders_enabled",
} as const;

/** Settings live in the database so admins can change them at runtime. */
export async function getSettings(): Promise<AppSettings> {
  const base = defaultSettings();
  const store = await db();
  const rows = await store.all("SELECT key, value FROM settings");
  const stored = new Map(rows.map((row) => [String(row.key), String(row.value)]));

  const interval = Number(stored.get(KEYS.reminderIntervalMinutes));
  const grace = Number(stored.get(KEYS.graceMinutes));
  const enabled = stored.get(KEYS.remindersEnabled);

  return {
    reminderIntervalMinutes:
      Number.isFinite(interval) && interval > 0
        ? Math.round(interval)
        : base.reminderIntervalMinutes,
    graceMinutes:
      Number.isFinite(grace) && grace >= 0 ? Math.round(grace) : base.graceMinutes,
    workStart: stored.get(KEYS.workStart) || base.workStart,
    workEnd: stored.get(KEYS.workEnd) || base.workEnd,
    remindersEnabled:
      enabled === undefined ? base.remindersEnabled : enabled !== "false",
    timezone: base.timezone,
  };
}

export async function saveSettings(
  patch: Partial<Omit<AppSettings, "timezone">>,
): Promise<void> {
  const store = await db();
  const at = new Date().toISOString();
  const entries: Array<[string, string]> = [];

  if (patch.reminderIntervalMinutes !== undefined) {
    entries.push([
      KEYS.reminderIntervalMinutes,
      String(Math.max(1, Math.round(patch.reminderIntervalMinutes))),
    ]);
  }
  if (patch.graceMinutes !== undefined) {
    entries.push([
      KEYS.graceMinutes,
      String(Math.max(0, Math.round(patch.graceMinutes))),
    ]);
  }
  if (patch.workStart !== undefined) entries.push([KEYS.workStart, patch.workStart]);
  if (patch.workEnd !== undefined) entries.push([KEYS.workEnd, patch.workEnd]);
  if (patch.remindersEnabled !== undefined) {
    entries.push([KEYS.remindersEnabled, patch.remindersEnabled ? "true" : "false"]);
  }

  for (const [key, value] of entries) {
    await store.run(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = ?, updated_at = ?`,
      [key, value, at, value, at],
    );
  }
}
