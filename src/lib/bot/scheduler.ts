import {
  addUpdate,
  createReminderIfAbsent,
  deleteReminder,
  getEmployee,
  getOpenSessions,
  getSentRemindersDueBefore,
  getTask,
  setReminderStatus,
  updateSession,
} from "../db/queries";
import { getSettings } from "../settings";
import { TelegramError, type TelegramSender } from "../telegram";
import {
  addMinutes,
  formatTime,
  isWithinWorkingHours,
  nextHalfCheckin,
  nextWorkingStart,
} from "../time";
import type { AppSettings, Employee } from "../types";
import { buildCheckinPrompt } from "./messages";

/** Next check-in moment for this employee based on their check-in mode. */
function nextCheckinAt(
  employee: Employee | null,
  now: Date,
  settings: AppSettings,
): string {
  if (employee?.checkin_mode === "halves") {
    return nextHalfCheckin(now, settings.workStart, settings.workEnd).toISOString();
  }
  return addMinutes(now, settings.reminderIntervalMinutes).toISOString();
}

export interface TickDeps {
  tg: TelegramSender;
  now?: () => Date;
}

export interface TickResult {
  sent: number;
  missing: number;
  advanced: number;
  failed: number;
}

let ticking = false;

/**
 * Runs once a minute from the bot process. Safe after crashes and restarts:
 *
 *  - every check-in slot is keyed by (session_id, due_at) with a unique index,
 *    so a slot can only ever produce one reminder;
 *  - session.next_checkin_at is the single source of truth for timing;
 *  - delivered-but-unanswered reminders become "missing" after the grace
 *    period — no content is ever invented on the employee's behalf.
 */
export async function runSchedulerTick(deps: TickDeps): Promise<TickResult> {
  if (ticking) return { sent: 0, missing: 0, advanced: 0, failed: 0 };
  ticking = true;
  const result: TickResult = { sent: 0, missing: 0, advanced: 0, failed: 0 };

  try {
    const now = deps.now ? deps.now() : new Date();
    const nowIso = now.toISOString();
    const settings = await getSettings();

    const openSessions = await getOpenSessions();
    const sessionById = new Map(openSessions.map((session) => [session.id, session]));

    /* 1. Undelivered answers become "missing" once the grace period passes. */
    const graceCutoff = addMinutes(now, -settings.graceMinutes).toISOString();
    const overdue = await getSentRemindersDueBefore(graceCutoff);
    const touched = new Set<string>();

    for (const reminder of overdue) {
      const session = sessionById.get(reminder.session_id);
      const task =
        session?.current_task_id ? await getTask(session.current_task_id) : null;

      await setReminderStatus(reminder.id, "missing");
      await addUpdate({
        employeeId: reminder.employee_id,
        sessionId: reminder.session_id,
        taskId: task?.id ?? null,
        type: "missing",
        message: `No update received for the ${formatTime(
          reminder.due_at,
        )} IST check-in.`,
        source: "system",
        status: "missing",
        reminderId: reminder.id,
        createdAt: nowIso,
      });
      result.missing += 1;
      touched.add(reminder.session_id);
    }

    // Give an employee a fresh window after a missed check-in so they are not
    // immediately asked again.
    for (const sessionId of touched) {
      const session = sessionById.get(sessionId);
      const employee = session ? await getEmployee(session.employee_id) : null;
      await updateSession(sessionId, {
        next_checkin_at: nextCheckinAt(employee, now, settings),
      });
    }

    /* 2. Send every check-in that is due right now. */
    for (const session of openSessions) {
      if (session.status !== "active") continue;
      if (!session.next_checkin_at) continue;
      if (new Date(session.next_checkin_at).getTime() > now.getTime()) continue;

      const employee = await getEmployee(session.employee_id);

      const advance = async () => {
        await updateSession(session.id, {
          next_checkin_at: nextCheckinAt(employee, now, settings),
        });
        result.advanced += 1;
      };

      if (!settings.remindersEnabled) {
        await advance();
        continue;
      }
      if (!isWithinWorkingHours(now, settings.workStart, settings.workEnd)) {
        await updateSession(session.id, {
          next_checkin_at: nextWorkingStart(
            now,
            settings.workStart,
            settings.workEnd,
          ).toISOString(),
        });
        result.advanced += 1;
        continue;
      }

      const dueAt = session.next_checkin_at;
      const { created, reminder } = await createReminderIfAbsent({
        employeeId: session.employee_id,
        sessionId: session.id,
        dueAt,
      });

      if (!created) {
        // Slot already exists — a restart or retry. Never send it twice.
        await advance();
        continue;
      }

      if (!employee) {
        await advance();
        continue;
      }

      const task = session.current_task_id
        ? await getTask(session.current_task_id)
        : null;
      const prompt = buildCheckinPrompt({
        employeeName: employee.name,
        now,
        session,
        task,
        reminderId: reminder.id,
      });

      try {
        // Employees talk to the bot 1:1, so the private chat id is the
        // Telegram user id stored on the employee record.
        const messageId = await deps.tg.sendMessage(employee.telegram_id, prompt.text, {
          keyboard: prompt.keyboard,
        });
        await setReminderStatus(reminder.id, "sent", {
          messageId: String(messageId),
          at: nowIso,
        });
        await advance();
        result.sent += 1;
      } catch (error) {
        // 4xx from Telegram (chat not found, bot blocked, …) means the
        // send can never succeed — mark failed and move on. Anything
        // else is a transient network failure: drop the reminder slot
        // and leave next_checkin_at in the past, so the next minute's
        // tick recreates the reminder and retries the send.
        const status =
          error instanceof TelegramError ? error.status : undefined;
        const permanent =
          status !== undefined && status >= 400 && status < 500;
        if (permanent) {
          console.error(
            `[scheduler] giving up on check-in to ${employee.name} (HTTP ${status}):`,
            error,
          );
          await setReminderStatus(reminder.id, "failed");
          await advance();
        } else {
          console.error(
            `[scheduler] check-in to ${employee.name} failed transiently, retrying next tick:`,
            error instanceof Error ? error.message : error,
          );
          await deleteReminder(reminder.id);
        }
        result.failed += 1;
      }
    }

    return result;
  } finally {
    ticking = false;
  }
}
