import { processProgressUpdate, transcribeVoice } from "../ai";
import { buildDailyWorkbook, buildMonthlyWorkbook } from "../excel";
import { getDailyReport, getMonthlyReport } from "../reports";
import {
  addUpdate,
  closeTask,
  createNote,
  createSession,
  createTask,
  endBreak,
  getOpenBreak,
  getOpenSession,
  getOutstandingReminders,
  getProject,
  getReminder,
  getTask,
  getTasksForSession,
  listProjects,
  setReminderStatus,
  setSessionProject,
  setTaskPr,
  setTaskProgress,
  skipOutstandingReminders,
  startBreak,
  updateSession,
  upsertTelegramEmployee,
} from "../db/queries";
import { getSettings } from "../settings";
import {
  escapeHtml,
  type TelegramMessage,
  type TelegramSender,
  type TelegramUpdate,
} from "../telegram";
import {
  addMinutes,
  dateKeyOf,
  formatDuration,
  formatTime,
  minutesBetween,
  monthKeyOf,
  nextHalfCheckin,
  workedMinutes,
} from "../time";
import type { Employee, UpdateSource, WorkSession, WorkTask } from "../types";
import {
  HELP_TEXT,
  sprintSummary,
  taskSummaryLine,
} from "./messages";

export interface BotDeps {
  tg: TelegramSender;
  now?: () => Date;
}

function clock(deps: BotDeps): Date {
  return deps.now ? deps.now() : new Date();
}

async function reply(
  deps: BotDeps,
  chatId: string,
  text: string,
  keyboard?: { text: string; callback_data: string }[][],
): Promise<void> {
  await deps.tg.sendMessage(chatId, text, { keyboard }).catch((error) => {
    console.error("[bot] failed to send message:", error);
  });
}

function parseProgressValue(
  text: string,
  fallback: number | null,
): number | null {
  // Explicit percentage anywhere: "75% done with API integration".
  const percentMatch = /(\d{1,3})\s*%/.exec(text);
  if (percentMatch) {
    const value = Number(percentMatch[1]);
    if (value >= 0 && value <= 100) return value;
  }
  // A bare number counts only when the message is nothing but the number —
  // otherwise "3 bugs fixed" would silently set task progress to 3%.
  const numberOnly = /^\s*(\d{1,3})\s*\.?\s*$/.exec(text);
  if (numberOnly) {
    const value = Number(numberOnly[1]);
    if (value >= 0 && value <= 100) return value;
  }
  return fallback;
}

async function nextCheckinFor(
  deps: BotDeps,
  employee?: Employee | null,
): Promise<{ iso: string; label: string }> {
  const settings = await getSettings();
  const now = clock(deps);
  const next =
    employee?.checkin_mode === "halves"
      ? nextHalfCheckin(now, settings.workStart, settings.workEnd)
      : addMinutes(now, settings.reminderIntervalMinutes);
  return { iso: next.toISOString(), label: formatTime(next) };
}

async function answerReminder(reminderId: string | null): Promise<void> {
  if (!reminderId) return;
  await setReminderStatus(reminderId, "answered");
}

async function closeOutstanding(session: WorkSession): Promise<string | null> {
  const outstanding = await getOutstandingReminders(session.id);
  for (const reminder of outstanding) {
    await setReminderStatus(reminder.id, "answered");
  }
  return outstanding.length > 0
    ? outstanding[outstanding.length - 1].id
    : null;
}

async function currentTask(session: WorkSession): Promise<WorkTask | null> {
  return session.current_task_id ? getTask(session.current_task_id) : null;
}

function displayName(from: {
  first_name: string;
  last_name?: string;
  username?: string;
  id: number;
}): string {
  const full = [from.first_name, from.last_name].filter(Boolean).join(" ").trim();
  return full || from.username || `Employee ${String(from.id).slice(-4)}`;
}

/* ------------------------------------------------------------------ */
/* Commands                                                           */
/* ------------------------------------------------------------------ */

async function handleReport(
  employee: Employee,
  chatId: string,
  deps: BotDeps,
  arg?: string,
): Promise<void> {
  const monthly = arg === "month" || arg === "monthly";
  const key = monthly ? monthKeyOf(clock(deps)) : dateKeyOf(clock(deps));
  const filename = `worktrack-${monthly ? "monthly" : "daily"}-${key}.xlsx`;
  const caption = monthly
    ? `📊 Your monthly report — ${key}`
    : `📊 Your daily report — ${key}`;
  try {
    let data: Buffer;
    if (monthly) {
      const report = await getMonthlyReport(key, clock(deps));
      data = await buildMonthlyWorkbook({
        ...report,
        rows: report.rows.filter((row) => row.employee.id === employee.id),
      });
    } else {
      const report = await getDailyReport(key, clock(deps));
      data = await buildDailyWorkbook({
        ...report,
        rows: report.rows.filter((row) => row.employee.id === employee.id),
      });
    }
    await deps.tg.sendDocument(chatId, filename, data, caption);
  } catch (error) {
    console.error("[bot] failed to send report:", error);
    await reply(
      deps,
      chatId,
      "⚠️ Could not build your report right now — please try again in a minute.",
    );
  }
}

async function handleWork(employee: Employee, chatId: string, deps: BotDeps) {
  const now = clock(deps);
  const existing = await getOpenSession(employee.id);
  if (existing) {
    const suffix =
      existing.status === "on_break"
        ? "\nYou are currently on a break — send /resume when you are back."
        : "";
    await reply(
      deps,
      chatId,
      `You are already checked in since <b>${formatTime(
        existing.login_at,
      )} IST</b>.${suffix}`,
    );
    return;
  }

  const settings = await getSettings();
  const nextCheckin = addMinutes(now, settings.reminderIntervalMinutes);
  const session = await createSession({
    employeeId: employee.id,
    loginAt: now.toISOString(),
    workDate: dateKeyOf(now),
    nextCheckinAt: nextCheckin.toISOString(),
    awaiting: "task_start",
  });
  await addUpdate({
    employeeId: employee.id,
    sessionId: session.id,
    type: "work",
    message: "Attendance started",
    source: "system",
    createdAt: now.toISOString(),
  });

  await reply(
    deps,
    chatId,
    [
      `✅ <b>Attendance started</b> at ${formatTime(now)} IST.`,
      "",
      "What are you working on right now? Send a short description (text or a voice note).",
      `First check-in at ${formatTime(nextCheckin)} IST.`,
    ].join("\n"),
  );
}

async function handleBreak(employee: Employee, chatId: string, deps: BotDeps) {
  const now = clock(deps);
  const session = await getOpenSession(employee.id);
  if (!session) {
    await reply(deps, chatId, "You are not checked in. Send /work to start your day.");
    return;
  }
  if (session.status === "on_break") {
    const open = await getOpenBreak(session.id);
    await reply(
      deps,
      chatId,
      `You are already on a break since <b>${formatTime(
        open?.started_at ?? now.toISOString(),
      )} IST</b>. Send /resume to continue working.`,
    );
    return;
  }

  await skipOutstandingReminders(session.id, now.toISOString());
  await startBreak({
    employeeId: employee.id,
    sessionId: session.id,
    startedAt: now.toISOString(),
  });
  await updateSession(session.id, {
    status: "on_break",
    awaiting: null,
    awaiting_reminder_id: null,
  });
  await addUpdate({
    employeeId: employee.id,
    sessionId: session.id,
    type: "break",
    message: "Break started",
    source: "system",
    createdAt: now.toISOString(),
  });

  await reply(
    deps,
    chatId,
    [
      `☕ <b>Break started</b> at ${formatTime(now)} IST.`,
      "Check-in reminders are paused. Send /resume when you are back.",
    ].join("\n"),
  );
}

async function handleResume(employee: Employee, chatId: string, deps: BotDeps) {
  const now = clock(deps);
  const session = await getOpenSession(employee.id);
  if (!session) {
    await reply(deps, chatId, "You are not checked in. Send /work to start your day.");
    return;
  }
  if (session.status !== "on_break") {
    await reply(deps, chatId, "You are not on a break right now.");
    return;
  }

  const openBreak = await getOpenBreak(session.id);
  let breakSeconds = 0;
  if (openBreak) {
    const closed = await endBreak(openBreak.id, now.toISOString());
    breakSeconds = closed?.seconds ?? 0;
  }
  const next = await nextCheckinFor(deps, employee);
  await updateSession(session.id, {
    status: "active",
    break_seconds: session.break_seconds + breakSeconds,
    next_checkin_at: next.iso,
  });
  await addUpdate({
    employeeId: employee.id,
    sessionId: session.id,
    type: "resume",
    message: `Break ended after ${formatDuration(Math.round(breakSeconds / 60))}`,
    source: "system",
    createdAt: now.toISOString(),
  });

  await reply(
    deps,
    chatId,
    [
      `▶️ <b>Welcome back</b> at ${formatTime(now)} IST.`,
      `Break duration: ${formatDuration(Math.round(breakSeconds / 60))}.`,
      `Next check-in at <b>${next.label} IST</b>.`,
    ].join("\n"),
  );
}

async function handleEnd(employee: Employee, chatId: string, deps: BotDeps) {
  const now = clock(deps);
  const session = await getOpenSession(employee.id);
  if (!session) {
    await reply(deps, chatId, "There is no open session to close.");
    return;
  }

  let breakSeconds = session.break_seconds;
  const openBreak = await getOpenBreak(session.id);
  if (openBreak) {
    const closed = await endBreak(openBreak.id, now.toISOString());
    breakSeconds += closed?.seconds ?? 0;
  }

  await skipOutstandingReminders(session.id, now.toISOString());
  const tasks = await getTasksForSession(session.id);
  for (const task of tasks) {
    if (task.status === "active") await closeTask(task.id, "closed");
  }

  await updateSession(session.id, {
    status: "ended",
    logout_at: now.toISOString(),
    break_seconds: breakSeconds,
    next_checkin_at: null,
    awaiting: null,
    awaiting_reminder_id: null,
    current_task_id: null,
  });
  await addUpdate({
    employeeId: employee.id,
    sessionId: session.id,
    type: "end",
    message: "Attendance closed",
    source: "system",
    createdAt: now.toISOString(),
  });

  const net = workedMinutes({
    loginAt: session.login_at,
    logoutAt: now,
    breakSeconds,
    now,
  });
  await reply(
    deps,
    chatId,
    sprintSummary({
      session: { ...session, logout_at: now.toISOString() },
      closedTasks: tasks.length,
      netMinutes: net,
      breakMinutes: Math.round(breakSeconds / 60),
    }),
  );
}

async function handleStatus(employee: Employee, chatId: string, deps: BotDeps) {
  const session = await getOpenSession(employee.id);
  if (!session) {
    await reply(
      deps,
      chatId,
      "You are not checked in right now.\nSend /work to start attendance.",
    );
    return;
  }
  const task = await currentTask(session);
  const now = clock(deps);
  const net = workedMinutes({
    loginAt: session.login_at,
    logoutAt: null,
    breakSeconds: session.break_seconds,
    now,
  });
  const outstanding = await getOutstandingReminders(session.id);

  await reply(
    deps,
    chatId,
    [
      `📊 <b>Status</b> · ${session.status === "on_break" ? "On break" : "Working"}`,
      `Login: ${formatTime(session.login_at)} IST (${formatDuration(
        minutesBetween(session.login_at, now),
      )} ago)`,
      `Net work: ${formatDuration(net)} · Breaks: ${formatDuration(
        Math.round(session.break_seconds / 60),
      )}`,
      `Task: ${taskSummaryLine(task)}`,
      outstanding.length > 0
        ? `Pending check-in since ${formatTime(outstanding[0].due_at)} IST`
        : session.next_checkin_at
          ? `Next check-in: ${formatTime(session.next_checkin_at)} IST`
          : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
}

/* ------------------------------------------------------------------ */
/* Free-form updates                                                  */
/* ------------------------------------------------------------------ */

async function resolveText(
  message: TelegramMessage,
  chatId: string,
  deps: BotDeps,
): Promise<{ text: string; source: UpdateSource } | null> {
  if (message.text?.trim()) {
    return { text: message.text.trim(), source: "text" };
  }
  const voice = message.voice ?? message.audio;
  if (!voice) return null;

  const audio = await deps.tg.downloadVoice(voice.file_id);
  if (!audio) {
    await reply(deps, chatId, "I could not download that voice note. Please try again.");
    return null;
  }
  const transcript = await transcribeVoice(audio.data, audio.mimeType);
  if (!transcript) {
    await reply(
      deps,
      chatId,
      [
        "🎙️ I received your voice note, but voice transcription is not configured.",
        "Please send the same update as text so it is recorded — nothing is saved from an untranscribed note.",
      ].join("\n"),
    );
    return null;
  }
  return { text: transcript, source: "voice" };
}

async function recordProgress(input: {
  employee: Employee;
  session: WorkSession;
  chatId: string;
  text: string;
  source: UpdateSource;
  reminderId: string | null;
  deps: BotDeps;
}): Promise<void> {
  const { employee, session, deps, chatId } = input;
  const task = await currentTask(session);
  const enriched = await processProgressUpdate({
    rawText: input.text,
    taskTitle: task?.title ?? null,
    previousProgress: task?.progress ?? null,
  });
  const message = enriched?.message ?? input.text;
  const progress =
    enriched?.progress ?? parseProgressValue(input.text, task?.progress ?? null);
  const now = clock(deps).toISOString();

  await addUpdate({
    employeeId: employee.id,
    sessionId: session.id,
    taskId: task?.id ?? null,
    type: "progress",
    message,
    progress,
    source: input.source,
    reminderId: input.reminderId,
    createdAt: now,
  });
  if (task && progress !== null) {
    await setTaskProgress(task.id, progress);
  }

  const next = await nextCheckinFor(deps, employee);
  await updateSession(session.id, {
    awaiting: null,
    awaiting_reminder_id: null,
    next_checkin_at: next.iso,
  });

  await reply(
    deps,
    chatId,
    [
      `✅ <b>Update saved</b> at ${formatTime(now)} IST.`,
      task ? `Task: ${taskSummaryLine(task)}` : "",
      progress !== null ? `Progress: <b>${progress}%</b>` : "",
      `Next check-in at <b>${formatTime(next.iso)} IST</b>.`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
}

async function handleFreeText(
  employee: Employee,
  message: TelegramMessage,
  chatId: string,
  deps: BotDeps,
) {
  const session = await getOpenSession(employee.id);
  if (!session) {
    await reply(
      deps,
      chatId,
      "You are not checked in yet.\nSend /work to start today's attendance.",
    );
    return;
  }

  const resolved = await resolveText(message, chatId, deps);
  if (!resolved) return;

  const now = clock(deps);
  const next = await nextCheckinFor(deps, employee);

  if (session.awaiting === "task_start") {
    const title = resolved.text.slice(0, 240);
    const task = await createTask({
      employeeId: employee.id,
      sessionId: session.id,
      title,
      projectId: session.current_project_id,
    });
    const reminderId = await closeOutstanding(session);
    await updateSession(session.id, {
      current_task_id: task.id,
      awaiting: null,
      awaiting_reminder_id: null,
      next_checkin_at: next.iso,
    });
    await addUpdate({
      employeeId: employee.id,
      sessionId: session.id,
      taskId: task.id,
      type: "task_start",
      message: title,
      source: resolved.source,
      reminderId,
    });
    await reply(
      deps,
      chatId,
      [
        "📌 <b>Task started</b>",
        taskSummaryLine(task),
        "",
        `Saved at ${formatTime(now)} IST. I will ask for an update at <b>${formatTime(
          next.iso,
        )} IST</b>.`,
      ].join("\n"),
    );
    return;
  }

  if (session.awaiting === "switch") {
    const title = resolved.text.slice(0, 240);
    const previous = await currentTask(session);
    if (previous && previous.status === "active") {
      await closeTask(previous.id, "switched");
    }
    const task = await createTask({
      employeeId: employee.id,
      sessionId: session.id,
      title,
      projectId: session.current_project_id,
    });
    await answerReminder(session.awaiting_reminder_id);
    await addUpdate({
      employeeId: employee.id,
      sessionId: session.id,
      taskId: task.id,
      type: "switch",
      message: title,
      source: resolved.source,
      reminderId: session.awaiting_reminder_id,
    });
    await updateSession(session.id, {
      current_task_id: task.id,
      awaiting: null,
      awaiting_reminder_id: null,
      next_checkin_at: next.iso,
    });
    await reply(
      deps,
      chatId,
      [
        "🔁 <b>Task switched</b>",
        previous ? `Closed: ${escapeHtml(previous.title)}` : "",
        `New task: ${taskSummaryLine(task)}`,
        `Next check-in at <b>${formatTime(next.iso)} IST</b>.`,
      ]
        .filter(Boolean)
        .join("\n"),
    );
    return;
  }

  if (session.awaiting === "blocker") {
    const messageText = resolved.text.slice(0, 600);
    const task = await currentTask(session);
    await answerReminder(session.awaiting_reminder_id);
    await addUpdate({
      employeeId: employee.id,
      sessionId: session.id,
      taskId: task?.id ?? null,
      type: "blocker",
      message: messageText,
      source: resolved.source,
      reminderId: session.awaiting_reminder_id,
    });
    await updateSession(session.id, {
      awaiting: null,
      awaiting_reminder_id: null,
      next_checkin_at: next.iso,
    });
    await reply(
      deps,
      chatId,
      [
        "🛑 <b>Blocker recorded</b>",
        `“${escapeHtml(messageText)}”`,
        "",
        "Your admin can see this on the dashboard.",
        `Next check-in at <b>${formatTime(next.iso)} IST</b>.`,
      ].join("\n"),
    );
    return;
  }

  if (session.awaiting === "note") {
    const messageText = resolved.text.slice(0, 600);
    const task = await currentTask(session);
    await answerReminder(session.awaiting_reminder_id);
    await addUpdate({
      employeeId: employee.id,
      sessionId: session.id,
      taskId: task?.id ?? null,
      type: "note",
      message: messageText,
      source: resolved.source,
      reminderId: session.awaiting_reminder_id,
    });
    await updateSession(session.id, {
      awaiting: null,
      awaiting_reminder_id: null,
      next_checkin_at: next.iso,
    });
    await reply(
      deps,
      chatId,
      [
        "✍️ <b>Update logged</b>",
        `“${escapeHtml(messageText)}”`,
        "",
        `Next check-in at <b>${formatTime(next.iso)} IST</b>.`,
      ].join("\n"),
    );
    return;
  }

  // Default: a free-form reply is progress on the current task, and it also
  // answers the pending check-in.
  const reminderId =
    (await closeOutstanding(session)) ?? session.awaiting_reminder_id;
  await recordProgress({
    employee,
    session,
    chatId,
    text: resolved.text,
    source: resolved.source,
    reminderId,
    deps,
  });
}

/* ------------------------------------------------------------------ */
/* Entry point                                                        */
/* ------------------------------------------------------------------ */

export async function handleTelegramUpdate(
  update: TelegramUpdate,
  deps: BotDeps,
): Promise<void> {
  if (update.callback_query) {
    await handleCallback(update.callback_query, deps);
    return;
  }
  const message = update.message;
  if (!message?.from || message.from.is_bot) return;
  const chatId = String(message.chat.id);

  const employee = await upsertTelegramEmployee({
    telegramId: String(message.from.id),
    name: displayName(message.from),
    username: message.from.username ?? null,
  });

  if (!employee.active) {
    await reply(deps, chatId, "Your access to WorkTrack has been disabled.");
    return;
  }

  const text = message.text?.trim() ?? "";
  if (text.startsWith("/")) {
    const command = text.split(/\s+/)[0].split("@")[0].toLowerCase();
    switch (command) {
      case "/start":
      case "/help":
        await reply(
          deps,
          chatId,
          `👋 <b>Welcome, ${escapeHtml(employee.name)}</b>\n\n${HELP_TEXT}`,
        );
        return;
      case "/work":
        await handleWork(employee, chatId, deps);
        return;
      case "/break":
        await handleBreak(employee, chatId, deps);
        return;
      case "/resume":
        await handleResume(employee, chatId, deps);
        return;
      case "/end":
        await handleEnd(employee, chatId, deps);
        return;
      case "/status":
        await handleStatus(employee, chatId, deps);
        return;
      case "/report":
        await handleReport(
          employee,
          chatId,
          deps,
          text.split(/\s+/)[1]?.toLowerCase(),
        );
        return;
      case "/update": {
        const session = await getOpenSession(employee.id);
        if (!session) {
          await reply(
            deps,
            chatId,
            "You are not checked in yet.\nSend /work to start today's attendance, then log updates.",
          );
          return;
        }
        await updateSession(session.id, {
          awaiting: "note",
          awaiting_reminder_id: null,
        });
        await reply(
          deps,
          chatId,
          "✍️ <b>Add update</b>\nType your update (or send a voice note) and I will log it against today's work.",
        );
        return;
      }
      case "/note": {
        const noteText = text.split(/\s+/).slice(1).join(" ").trim();
        if (!noteText) {
          await reply(
            deps,
            chatId,
            "📝 <b>Save a note</b>\nSend it like this:\n<code>/note your note text here</code>\n\nIt lands in the dashboard under Notes.",
          );
          return;
        }
        const title =
          noteText.length > 60 ? `${noteText.slice(0, 57)}…` : noteText;
        await createNote({
          employeeId: employee.id,
          title,
          content: noteText,
          source: "bot",
        });
        await reply(deps, chatId, "📝 Note saved — see the dashboard → Notes.");
        return;
      }
      case "/project": {
        const session = await getOpenSession(employee.id);
        if (!session) {
          await reply(
            deps,
            chatId,
            "You are not checked in yet.\nSend /work to start today's attendance, then pick a project.",
          );
          return;
        }
        const projects = await listProjects(true);
        if (projects.length === 0) {
          await reply(
            deps,
            chatId,
            "No projects configured yet — ask your admin to add them on the dashboard → Projects.",
          );
          return;
        }
        const current = session.current_project_id
          ? await getProject(session.current_project_id)
          : null;
        const keyboard = projects.map((project) => [
          {
            text: `${project.id === session.current_project_id ? "✅ " : ""}${project.name}`,
            callback_data: `proj:${project.id}`,
          },
        ]);
        keyboard.push([{ text: "🚫 No project", callback_data: "proj:none" }]);
        await deps.tg.sendMessage(
          chatId,
          [
            "📁 <b>Pick your project</b>",
            current ? `Current: <b>${escapeHtml(current.name)}</b>` : "No project selected.",
            "New tasks will be tagged with it.",
          ].join("\n"),
          { keyboard },
        );
        return;
      }
      case "/pr": {
        const url = text.split(/\s+/)[1]?.trim() ?? "";
        if (!/^https?:\/\/\S+/.test(url)) {
          await reply(
            deps,
            chatId,
            "🔗 <b>Attach a PR link</b>\nSend it like this:\n<code>/pr https://github.com/org/repo/pull/123</code>\n\nIt attaches to your current task.",
          );
          return;
        }
        const session = await getOpenSession(employee.id);
        const task = session ? await currentTask(session) : null;
        if (!task) {
          await reply(
            deps,
            chatId,
            "No active task to attach the PR to.\nStart a task first (answer a check-in), then send /pr again.",
          );
          return;
        }
        await setTaskPr(task.id, url);
        await reply(
          deps,
          chatId,
          `🔗 PR linked to <b>${escapeHtml(task.title)}</b>\n${escapeHtml(url)}`,
        );
        return;
      }
      default:
        await reply(deps, chatId, `Unknown command.\n\n${HELP_TEXT}`);
        return;
    }
  }

  await handleFreeText(employee, message, chatId, deps);
}

async function handleCallback(
  callback: TelegramUpdate["callback_query"],
  deps: BotDeps,
): Promise<void> {
  if (!callback?.from) return;
  const chatId = callback.message
    ? String(callback.message.chat.id)
    : String(callback.from.id);

  const employee = await upsertTelegramEmployee({
    telegramId: String(callback.from.id),
    name: displayName(callback.from),
    username: callback.from.username ?? null,
  });

  const session = await getOpenSession(employee.id);
  const [action, reminderId] = (callback.data ?? "").split(":");

  // Project picker callbacks carry a project id, not a reminder.
  if (action === "proj") {
    if (!session) {
      await deps.tg
        .answerCallbackQuery(callback.id, "Check in with /work first.")
        .catch(() => undefined);
      return;
    }
    const projectId = reminderId === "none" ? null : reminderId;
    const project = projectId ? await getProject(projectId) : null;
    if (projectId && !project) {
      await deps.tg
        .answerCallbackQuery(callback.id, "That project no longer exists.")
        .catch(() => undefined);
      return;
    }
    await setSessionProject(session.id, project?.id ?? null);
    await deps.tg
      .answerCallbackQuery(
        callback.id,
        project ? `Project set: ${project.name}` : "Project cleared",
      )
      .catch(() => undefined);
    await reply(
      deps,
      chatId,
      project
        ? `📁 Project set to <b>${escapeHtml(project.name)}</b> — new tasks will be tagged with it.`
        : "📁 Project cleared — new tasks will have no project.",
    );
    return;
  }

  const reminder = reminderId ? await getReminder(reminderId) : null;

  if (!session || !reminder || reminder.employee_id !== employee.id) {
    await deps.tg
      .answerCallbackQuery(callback.id, "This check-in is no longer active.")
      .catch(() => undefined);
    return;
  }
  if (reminder.status !== "sent" && reminder.status !== "pending") {
    await deps.tg
      .answerCallbackQuery(callback.id, "This check-in was already answered.")
      .catch(() => undefined);
    return;
  }

  if (reminder.status === "sent") {
    await setReminderStatus(reminder.id, "answered");
  }
  if (callback.message) {
    await deps.tg
      .editMessageReplyMarkup(
        String(callback.message.chat.id),
        callback.message.message_id,
      )
      .catch(() => undefined);
  }

  const task = await currentTask(session);
  const now = clock(deps);
  const next = await nextCheckinFor(deps, employee);

  switch (action) {
    case "continue": {
      await addUpdate({
        employeeId: employee.id,
        sessionId: session.id,
        taskId: task?.id ?? null,
        type: "continue",
        message: task ? `Continuing: ${task.title}` : "Continuing previous task",
        progress: task?.progress ?? null,
        source: "system",
        reminderId: reminder.id,
        createdAt: now.toISOString(),
      });
      await updateSession(session.id, {
        next_checkin_at: next.iso,
        awaiting: null,
        awaiting_reminder_id: null,
      });
      await deps.tg
        .answerCallbackQuery(callback.id, "Continuing your task")
        .catch(() => undefined);
      await reply(
        deps,
        chatId,
        [
          "✅ <b>Continuing</b>",
          task
            ? taskSummaryLine(task)
            : "No task on record — send what you are working on.",
          `Next check-in at <b>${formatTime(next.iso)} IST</b>.`,
        ].join("\n"),
      );
      return;
    }
    case "progress": {
      await updateSession(session.id, {
        awaiting: "progress",
        awaiting_reminder_id: reminder.id,
        next_checkin_at: next.iso,
      });
      await deps.tg.answerCallbackQuery(callback.id).catch(() => undefined);
      await reply(
        deps,
        chatId,
        [
          "📈 <b>Progress update</b>",
          task ? taskSummaryLine(task) : "",
          "",
          "What is the progress? Send a message like “70% done with API wiring” or just describe it.",
        ]
          .filter(Boolean)
          .join("\n"),
      );
      return;
    }
    case "switch": {
      await updateSession(session.id, {
        awaiting: "switch",
        awaiting_reminder_id: reminder.id,
        next_checkin_at: next.iso,
      });
      await deps.tg.answerCallbackQuery(callback.id).catch(() => undefined);
      await reply(
        deps,
        chatId,
        "🔁 <b>Switch task</b>\nWhat are you switching to? Send the new task description.",
      );
      return;
    }
    case "blocker": {
      await updateSession(session.id, {
        awaiting: "blocker",
        awaiting_reminder_id: reminder.id,
        next_checkin_at: next.iso,
      });
      await deps.tg.answerCallbackQuery(callback.id).catch(() => undefined);
      await reply(
        deps,
        chatId,
        "🛑 <b>Report a blocker</b>\nTell me what is blocking you. This is saved for your admin.",
      );
      return;
    }
    case "note": {
      await updateSession(session.id, {
        awaiting: "note",
        awaiting_reminder_id: reminder.id,
        next_checkin_at: next.iso,
      });
      await deps.tg.answerCallbackQuery(callback.id).catch(() => undefined);
      await reply(
        deps,
        chatId,
        "✍️ <b>Add update</b>\nType your update (or send a voice note) and I will log it against today's work.",
      );
      return;
    }
    default:
      await deps.tg
        .answerCallbackQuery(callback.id, "Unknown action")
        .catch(() => undefined);
  }
}

