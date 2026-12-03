/**
 * End-to-end integration test against a throwaway SQLite database.
 *
 *   npm test
 *
 * It drives the real bot handler with a fake Telegram transport, runs the real
 * scheduler with a controllable clock, and checks the database, reports and
 * Excel output. It never touches Supabase or the real Telegram API.
 */
import { existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const dbFile = `.data/smoke-${Date.now()}.db`;
process.env.SQLITE_PATH = dbFile;
delete process.env.DATABASE_URL;
delete process.env.SUPABASE_DB_URL;
delete process.env.POSTGRES_URL;
delete process.env.AI_API_KEY;
delete process.env.OPENAI_API_KEY;
process.env.REMINDER_INTERVAL_MINUTES = "30";
process.env.REMINDER_GRACE_MINUTES = "10";
process.env.REMINDERS_ENABLED = "true";

import { handleTelegramUpdate } from "../src/lib/bot/handler";
import { runSchedulerTick } from "../src/lib/bot/scheduler";
import { buildDailyWorkbook, buildMonthlyWorkbook } from "../src/lib/excel";
import { getDailyReport, getMonthlyReport } from "../src/lib/reports";
import { buildDailyUpdate } from "../src/lib/update-builder";
import { db } from "../src/lib/db/executor";
import {
  createNote,
  createProject,
  createReminderIfAbsent,
  createTask,
  deleteNote,
  getEmployeeByTelegramId,
  getNote,
  getOpenSession,
  getOutstandingReminders,
  getReminder,
  getSession,
  getTask,
  getTasksForSession,
  getUpdatesForSession,
  listNotes,
  listProjects,
  setEmployeeCheckinMode,
  updateNote,
  updateSession,
} from "../src/lib/db/queries";
import { getSettings, saveSettings } from "../src/lib/settings";
import { credentialsValid, createSessionToken, verifySessionToken } from "../src/lib/session";
import type { TelegramSender, TelegramUpdate } from "../src/lib/telegram";
import {
  dateKeyOf,
  isWithinWorkingHours,
  monthKeyOf,
  nextHalfCheckin,
} from "../src/lib/time";

interface SentMessage {
  chatId: string;
  text: string;
  keyboard?: { text: string; callback_data: string }[][];
}

const messages: SentMessage[] = [];
const callbackAnswers: string[] = [];

const tg: TelegramSender = {
  async sendMessage(chatId, text, options) {
    messages.push({ chatId, text, keyboard: options?.keyboard });
    return messages.length;
  },
  async answerCallbackQuery(_id, text) {
    callbackAnswers.push(text ?? "");
  },
  async editMessageReplyMarkup() {},
  async downloadVoice() {
    return { data: Buffer.from("fake-ogg-audio"), mimeType: "audio/ogg" };
  },
  async sendDocument(chatId, filename, _data, caption) {
    messages.push({
      chatId,
      text: `📎 ${filename} — ${caption ?? ""}`,
      keyboard: undefined,
    });
    return messages.length;
  },
};

let clock = new Date("2026-11-30T03:40:00.000Z"); // 09:10 IST
const deps = { tg, now: () => clock };
const tick = () => runSchedulerTick({ tg, now: () => clock });

const TELEGRAM_ID = 900001;
const FROM = {
  id: TELEGRAM_ID,
  is_bot: false,
  first_name: "Test",
  last_name: "Employee",
  username: "tester",
};

let updateId = 0;

function advance(minutes: number) {
  clock = new Date(clock.getTime() + minutes * 60_000);
}

async function sendText(text: string) {
  updateId += 1;
  const update: TelegramUpdate = {
    update_id: updateId,
    message: {
      message_id: updateId,
      date: Math.floor(clock.getTime() / 1000),
      chat: { id: TELEGRAM_ID, type: "private" },
      from: FROM,
      text,
    },
  };
  await handleTelegramUpdate(update, deps);
}

async function sendVoice() {
  updateId += 1;
  await handleTelegramUpdate(
    {
      update_id: updateId,
      message: {
        message_id: updateId,
        date: Math.floor(clock.getTime() / 1000),
        chat: { id: TELEGRAM_ID, type: "private" },
        from: FROM,
        voice: { file_id: "voice-1", duration: 6, mime_type: "audio/ogg" },
      },
    },
    deps,
  );
}

async function pressButton(callbackData: string) {
  updateId += 1;
  await handleTelegramUpdate(
    {
      update_id: updateId,
      callback_query: {
        id: `cb-${updateId}`,
        from: FROM,
        data: callbackData,
        message: {
          message_id: updateId,
          date: Math.floor(clock.getTime() / 1000),
          chat: { id: TELEGRAM_ID, type: "private" },
        },
      },
    },
    deps,
  );
}

function lastMessage(): SentMessage | undefined {
  return messages[messages.length - 1];
}

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function section(title: string) {
  console.log(`\n${title}`);
}

async function main() {
  section("Attendance and task start");
  await sendText("/work");
  const employee = await getEmployeeByTelegramId(String(TELEGRAM_ID));
  check("employee auto-registered from Telegram", Boolean(employee));
  let session = await getOpenSession(employee!.id);
  check("session is active", session?.status === "active");
  check(
    "first check-in is 30 minutes after login",
    session?.next_checkin_at === new Date(clock.getTime() + 30 * 60_000).toISOString(),
  );
  check("bot confirms attendance", (lastMessage()?.text ?? "").includes("Attendance started"));

  await sendText("/work");
  const duplicate = await getOpenSession(employee!.id);
  check("a second /work does not open another session", duplicate?.id === session?.id);
  check("bot explains existing check-in", (lastMessage()?.text ?? "").includes("already checked in"));

  await sendText("Building the payments API");
  session = await getOpenSession(employee!.id);
  const task = session?.current_task_id ? await getTask(session.current_task_id) : null;
  check("task stored from text", task?.title === "Building the payments API");
  check("awaiting task_start cleared", session?.awaiting === null);

  section("Scheduled check-in and duplicate prevention");
  advance(30);
  const firstTick = await tick();
  check("one check-in sent when due", firstTick.sent === 1, `sent=${firstTick.sent}`);
  const checkin = lastMessage();
  check("check-in has five action buttons", checkin?.keyboard?.flat().length === 5);
  check("keyboard offers continue, progress, switch, blocker and note", (() => {
    const data = checkin?.keyboard?.flat().map((button) => button.callback_data.split(":")[0]) ?? [];
    return ["continue", "progress", "switch", "blocker", "note"].every((action) => data.includes(action));
  })());

  const reminder = (await getOutstandingReminders(session!.id))[0];
  check("reminder stored as sent", reminder?.status === "sent");

  // Simulate a crash before next_checkin_at was advanced, then restart.
  const beforeRestart = messages.length;
  await updateSession(session!.id, { next_checkin_at: reminder.due_at });
  const restartTick = await tick();
  check(
    "restart never re-sends a check-in for the same slot",
    restartTick.sent === 0 && messages.length === beforeRestart,
    `sent=${restartTick.sent}`,
  );

  section("Continue task");
  await pressButton(`continue:${reminder.id}`);
  let updates = await getUpdatesForSession(session!.id);
  check("continue update recorded", updates.some((entry) => entry.type === "continue"));
  check("reminder marked answered", (await getReminder(reminder.id))?.status === "answered");
  check("next check-in rescheduled", Boolean((await getSession(session!.id))?.next_checkin_at));

  section("Voice update without AI");
  const beforeVoice = (await getUpdatesForSession(session!.id)).length;
  await sendVoice();
  check(
    "untranscribed voice is not stored as a fake update",
    (await getUpdatesForSession(session!.id)).length === beforeVoice,
  );
  check(
    "bot asks for text instead",
    (lastMessage()?.text ?? "").includes("transcription is not configured"),
  );

  section("Progress update");
  advance(30);
  const secondTick = await tick();
  check("second check-in sent", secondTick.sent === 1);
  const secondReminder = (await getOutstandingReminders(session!.id))[0];
  await pressButton(`progress:${secondReminder.id}`);
  check("bot asks for progress detail", (lastMessage()?.text ?? "").includes("Progress update"));
  await sendText("75% done with API integration");
  const progressedTask = await getTask(task!.id);
  check("progress percentage parsed from text", progressedTask?.progress === 75, `progress=${progressedTask?.progress}`);

  await sendText("/report");
  check(
    "bot DMs the employee their own daily Excel report",
    (lastMessage()?.text ?? "").includes("worktrack-daily"),
    lastMessage()?.text,
  );
  updates = await getUpdatesForSession(session!.id);
  check("progress message stored verbatim without AI", updates.some((entry) =>
    entry.type === "progress" && entry.message === "75% done with API integration",
  ));

  section("Switch task");
  advance(30);
  await tick();
  const thirdReminder = (await getOutstandingReminders(session!.id))[0];
  await pressButton(`switch:${thirdReminder.id}`);
  await sendText("Writing deployment docs");
  session = await getOpenSession(employee!.id);
  const oldTask = await getTask(task!.id);
  const newTask = session?.current_task_id ? await getTask(session.current_task_id) : null;
  check("previous task closed as switched", oldTask?.status === "switched");
  check("new task is active", newTask?.status === "active" && newTask?.title === "Writing deployment docs");
  check("session points at the new task", session?.current_task_id === newTask?.id);

  section("Blocker");
  advance(30);
  await tick();
  const fourthReminder = (await getOutstandingReminders(session!.id))[0];
  await pressButton(`blocker:${fourthReminder.id}`);
  await sendText("Waiting on staging credentials from IT");
  updates = await getUpdatesForSession(session!.id);
  check("blocker recorded", updates.some((entry) =>
    entry.type === "blocker" && entry.message === "Waiting on staging credentials from IT",
  ));

  section("Break and resume");
  await sendText("/break");
  session = await getOpenSession(employee!.id);
  check("session paused on break", session?.status === "on_break");
  advance(20);
  const breakTick = await tick();
  check("no check-ins while on break", breakTick.sent === 0);
  await sendText("/resume");
  session = await getOpenSession(employee!.id);
  check("break duration recorded", session?.break_seconds === 20 * 60, `seconds=${session?.break_seconds}`);
  check("session active again", session?.status === "active");

  section("Missing update handling");
  advance(30);
  const dueTick = await tick();
  check("check-in sent after resume", dueTick.sent === 1);
  advance(11);
  const missingTick = await tick();
  check("unanswered check-in marked missing", missingTick.missing === 1, `missing=${missingTick.missing}`);
  updates = await getUpdatesForSession(session!.id);
  const missing = updates.find((entry) => entry.type === "missing");
  check("missing update stored with status missing", missing?.status === "missing");
  check(
    "missing record does not invent any progress",
    missing?.progress === null && (missing?.message ?? "").startsWith("No update received"),
    `message=${missing?.message}`,
  );

  section("Projects, PR links and halves mode");
  const project = await createProject("GCX");
  check(
    "project created and listed",
    (await listProjects(true)).some((entry) => entry.id === project.id),
  );

  await sendText("/project");
  const picker = lastMessage();
  check(
    "project picker offers the project",
    (picker?.keyboard ?? [])
      .flat()
      .some((button) => button.callback_data === `proj:${project.id}`),
  );

  await pressButton(`proj:${project.id}`);
  const withProject = await getOpenSession(employee!.id);
  check("session tagged with project", withProject?.current_project_id === project.id);

  const tagged = await createTask({
    employeeId: employee!.id,
    sessionId: withProject!.id,
    title: "Tagged follow-up task",
    projectId: project.id,
  });
  check("new task inherits the project", (await getTask(tagged.id))?.project_id === project.id);

  await sendText("/pr https://github.com/XDCIndia/xOneGo/pull/123");
  check(
    "bot confirms PR link",
    (lastMessage()?.text ?? "").includes("PR linked"),
  );
  const prSession = await getSession(withProject!.id);
  const prTask = prSession?.current_task_id
    ? await getTask(prSession.current_task_id)
    : null;
  check(
    "PR url stored on current task",
    prTask?.pr_url === "https://github.com/XDCIndia/xOneGo/pull/123",
  );

  await sendText("/pr not-a-link");
  check(
    "invalid PR input shows usage",
    (lastMessage()?.text ?? "").includes("/pr https://github.com"),
  );

  // Halves mode: two check-ins per day at 25% and 75% of working hours.
  const settingsNow = await getSettings();
  const morning = new Date("2026-11-30T04:00:00.000Z"); // 09:30 IST
  check(
    "halves mode picks the first-half slot",
    nextHalfCheckin(morning, "09:00", "18:00").toISOString() ===
      "2026-11-30T05:45:00.000Z", // 11:15 IST
  );
  const evening = new Date("2026-11-30T12:00:00.000Z"); // 17:30 IST
  check(
    "halves mode rolls to tomorrow after both slots",
    nextHalfCheckin(evening, "09:00", "18:00").toISOString() ===
      "2026-12-01T05:45:00.000Z",
  );

  await setEmployeeCheckinMode(employee!.id, "halves");
  await updateSession(withProject!.id, {
    next_checkin_at: new Date(clock.getTime() - 60_000).toISOString(),
  });
  const halvesTick = await runSchedulerTick({ tg, now: () => clock });
  check("halves mode still sends due check-ins", halvesTick.sent === 1);
  const afterHalves = await getSession(withProject!.id);
  check(
    "next check-in lands on a half slot",
    afterHalves?.next_checkin_at ===
      nextHalfCheckin(clock, settingsNow.workStart, settingsNow.workEnd).toISOString(),
  );
  await setEmployeeCheckinMode(employee!.id, "interval");

  section("End of day");
  await sendText("/end");
  const ended = await getSession(session!.id);
  check("session closed", ended?.status === "ended" && Boolean(ended?.logout_at));
  const tasks = await getTasksForSession(session!.id);
  check("no task left active", tasks.every((entry) => entry.status !== "active"));
  check("logout confirmation sent", (lastMessage()?.text ?? "").includes("Day closed"));
  check("check-in reminders stopped", (await getSession(session!.id))?.next_checkin_at === null);

  section("Reporting");
  const report = await getDailyReport(dateKeyOf(clock.toISOString()), clock);
  const row = report.rows.find((entry) => entry.employee.id === employee!.id);
  check("dashboard shows the employee", Boolean(row));
  check("worked minutes computed", (row?.workedMinutes ?? 0) > 0, `minutes=${row?.workedMinutes}`);
  check("missing count surfaced", row?.missingCount === 1, `missing=${row?.missingCount}`);
  check("answered update count", (row?.updateCount ?? 0) >= 5, `updates=${row?.updateCount}`);
  check("sessions span the day", report.sessions.length === 1);
  check("breaks tracked", report.breaks.length === 1);

  const monthly = await getMonthlyReport(monthKeyOf(clock.toISOString()), clock);
  check("monthly report aggregates the day", monthly.days.length === 1 && monthly.totals.workedMinutes > 0);

  const dailyXlsx = await buildDailyWorkbook(report);
  check("daily Excel workbook generated", dailyXlsx.length > 5000 && dailyXlsx.subarray(0, 2).toString() === "PK");
  const monthlyXlsx = await buildMonthlyWorkbook(monthly);
  check("monthly Excel workbook generated", monthlyXlsx.length > 5000 && monthlyXlsx.subarray(0, 2).toString() === "PK");

  section("Idempotent reminder slots");
  const slot = "2027-01-04T04:40:00.000Z";
  const firstSlot = await createReminderIfAbsent({
    employeeId: employee!.id,
    sessionId: session!.id,
    dueAt: slot,
  });
  const secondSlot = await createReminderIfAbsent({
    employeeId: employee!.id,
    sessionId: session!.id,
    dueAt: slot,
  });
  check("same slot is only created once", firstSlot.created && !secondSlot.created);
  check("both calls return the same reminder", firstSlot.reminder.id === secondSlot.reminder.id);

  section("Settings and working hours");
  await saveSettings({ reminderIntervalMinutes: 15, workStart: "09:00", workEnd: "18:00" });
  const settings = await getSettings();
  check("reminder interval is configurable", settings.reminderIntervalMinutes === 15);
  check(
    "working hours gate evaluated in IST",
    isWithinWorkingHours("2026-11-30T03:40:00.000Z", "09:00", "18:00") &&
      !isWithinWorkingHours("2026-11-30T13:00:00.000Z", "09:00", "18:00"),
  );

  section("Notes");
  await sendText("/note Follow up with the manager about the GCX demo");
  const botNote = (await listNotes()).find((note) => note.source === "bot");
  check(
    "bot /note saves a note",
    botNote?.content === "Follow up with the manager about the GCX demo",
  );
  check("bot note linked to employee", botNote?.employee_id === employee?.id);
  check(
    "bot confirms note saved",
    (lastMessage()?.text ?? "").includes("Note saved"),
  );

  await sendText("/note");
  check(
    "bare /note shows usage",
    (lastMessage()?.text ?? "").includes("/note your note text"),
  );

  const dashNote = await createNote({
    title: "Dashboard note",
    content: "Written from the admin dashboard",
    source: "dashboard",
  });
  check(
    "dashboard note created without employee",
    (await getNote(dashNote.id))?.employee_name === null,
  );
  await updateNote(dashNote.id, { title: "Dashboard note v2", content: "Edited" });
  const edited = await getNote(dashNote.id);
  check(
    "note edit applies",
    edited?.title === "Dashboard note v2" && edited?.content === "Edited",
  );
  await deleteNote(dashNote.id);
  check("note deleted", (await getNote(dashNote.id)) === null);

  section("Daily update builder");
  const dayReport = await getDailyReport(dateKeyOf(clock));
  const built = buildDailyUpdate(
    dayReport,
    await listNotes(),
    await listProjects(),
    dateKeyOf(clock),
  );
  check("update has a date header", built.startsWith("Daily Update — "));
  check("update lists the team line", built.includes("TEAM"));
  check("update names the employee", built.includes("TEST EMPLOYEE"));
  check(
    "update includes the completed task",
    built.includes("Building the payments API"),
  );
  check("update groups by project", built.includes("[GCX]"));
  check(
    "update includes the PR link",
    built.includes("PR: https://github.com/XDCIndia/xOneGo/pull/123"),
  );
  check("update includes time line", built.includes("Time: "));
  check("update skips empty sections", !built.includes("Blockers\n\n"));
  const emptyDay = buildDailyUpdate(
    await getDailyReport("1999-01-01"),
    [],
    [],
    "1999-01-01",
  );
  check(
    "empty day stays minimal",
    !emptyDay.includes("TEST EMPLOYEE") && emptyDay.includes("TEAM"),
  );

  section("Admin session security");
  process.env.ADMIN_EMAIL = "admin@example.com";
  process.env.ADMIN_PASSWORD = "correct-horse";
  process.env.AUTH_SECRET = "test-secret";
  const token = createSessionToken("admin@example.com");
  check("signed token verifies", verifySessionToken(token)?.email === "admin@example.com");
  check("tampered token rejected", verifySessionToken(`${token}x`) === null);
  check("valid credentials accepted", credentialsValid("admin@example.com", "correct-horse"));
  check("wrong password rejected", !credentialsValid("admin@example.com", "nope"));
  check("wrong email rejected", !credentialsValid("other@example.com", "correct-horse"));

  await db().then((store) => store.close());

  console.log(`\n${"-".repeat(60)}`);
  console.log(`${passed} checks passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log("\nFailed checks:");
    for (const failure of failures) console.log(`  - ${failure}`);
  }
  console.log("-".repeat(60));

  const absolute = resolve(process.cwd(), dbFile);
  for (const suffix of ["", "-wal", "-shm"]) {
    if (existsSync(`${absolute}${suffix}`)) rmSync(`${absolute}${suffix}`);
  }

  process.exit(failures.length > 0 ? 1 : 0);
}

main().catch(async (error) => {
  console.error("\nSmoke test crashed:", error);
  process.exit(1);
});
