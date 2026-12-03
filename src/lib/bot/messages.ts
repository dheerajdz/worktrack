import { escapeHtml, type InlineKeyboardButton } from "../telegram";
import { formatDuration, formatTime, workedMinutes } from "../time";
import type { WorkSession, WorkTask } from "../types";

export const HELP_TEXT = [
  "<b>WorkTrack commands</b>",
  "",
  "/work — start attendance for the day",
  "/break — pause work and reminders",
  "/resume — end a break and continue",
  "/status — see your current progress",
  "/report — get today's Excel report in chat (/report month for monthly)",
  "/update — log a work update manually, any time",
  "/note <text> — save a note to the dashboard",
  "/project — pick the project your tasks belong to",
  "/pr <link> — attach a GitHub PR link to your current task",
  "/end — finish the day and log out",
  "",
  "Every check-in asks what you are working on. You can reply with text or a voice note. Use the buttons on the check-in message to continue your task, report progress, switch tasks or report a blocker.",
].join("\n");

export function buildCheckinPrompt(input: {
  employeeName: string;
  now: Date;
  session: WorkSession;
  task: WorkTask | null;
  reminderId: string;
}): { text: string; keyboard: InlineKeyboardButton[][] } {
  const net = workedMinutes({
    loginAt: input.session.login_at,
    logoutAt: null,
    breakSeconds: input.session.break_seconds,
    now: input.now,
  });

  const lines = [
    "⏰ <b>Work update check-in</b>",
    `${escapeHtml(input.employeeName)}, it is ${formatTime(input.now)} IST.`,
    "",
    `📌 Current task: <b>${escapeHtml(input.task?.title ?? "not set")}</b>${
      input.task?.progress !== null && input.task?.progress !== undefined
        ? ` · ${input.task.progress}%`
        : ""
    }`,
    `🕒 Working since ${formatTime(input.session.login_at)} · Break ${formatDuration(
      Math.round(input.session.break_seconds / 60),
    )} · Net ${formatDuration(net)}`,
    "",
    "What is the status? Tap an option or just type your update.",
  ];

  return {
    text: lines.join("\n"),
    keyboard: [
      [
        {
          text: "✅ Continue previous task",
          callback_data: `continue:${input.reminderId}`,
        },
      ],
      [
        { text: "📈 Report progress", callback_data: `progress:${input.reminderId}` },
        { text: "🔁 Switch task", callback_data: `switch:${input.reminderId}` },
      ],
      [
        { text: "🛑 Report blocker", callback_data: `blocker:${input.reminderId}` },
        { text: "✍️ Add update", callback_data: `note:${input.reminderId}` },
      ],
    ],
  };
}

export function taskSummaryLine(task: WorkTask | null): string {
  if (!task) return "No active task recorded.";
  const progress =
    task.progress === null || task.progress === undefined
      ? ""
      : ` · ${task.progress}% complete`;
  return `<b>${escapeHtml(task.title)}</b>${progress}`;
}

export function sprintSummary(input: {
  session: WorkSession;
  closedTasks: number;
  netMinutes: number;
  breakMinutes: number;
}): string {
  return [
    "🏁 <b>Day closed</b>",
    `Login ${formatTime(input.session.login_at)} → Logout ${formatTime(
      input.session.logout_at ?? new Date().toISOString(),
    )} IST`,
    `Net work: <b>${formatDuration(input.netMinutes)}</b> · Breaks: ${formatDuration(
      input.breakMinutes,
    )}`,
    `Tasks handled: ${input.closedTasks}`,
    "",
    "Your attendance and updates are saved. Send /work to start again.",
  ].join("\n");
}
