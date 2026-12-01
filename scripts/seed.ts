/**
 * Demo data for the dashboard. This is sample data and is clearly labelled in
 * the README; the production bot never creates anything like it.
 *
 *   npm run seed            (local SQLite only)
 *   SEED_FORCE=true npm run seed   (also allowed against DATABASE_URL)
 */
import {
  addUpdate,
  createSession,
  createTask,
  endBreak,
  startBreak,
  updateSession,
  upsertTelegramEmployee,
} from "../src/lib/db/queries";
import { db } from "../src/lib/db/executor";
import {
  addDays,
  dateKeyOf,
  formatTime,
  istStartOfDay,
  minutesBetween,
  todayKey,
} from "../src/lib/time";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // Optional.
  }
}

async function main() {
  const remote = Boolean(process.env.DATABASE_URL?.trim());
  if (remote && process.env.SEED_FORCE !== "true") {
    console.error(
      "Refusing to wipe a remote database. Re-run with SEED_FORCE=true if this is a demo Supabase project.",
    );
    process.exit(1);
  }

  const store = await db();
  for (const table of ["updates", "reminders", "breaks", "tasks", "sessions", "employees", "settings"]) {
    await store.run(`DELETE FROM ${table}`);
  }

  const now = new Date();
  const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
  const today = todayKey();
  const yesterday = addDays(today, -1);
  const dayStart = istStartOfDay(yesterday)?.getTime() ?? now.getTime();
  const yesterdayAt = (hours: number, minutes: number) =>
    new Date(dayStart + (hours * 60 + minutes) * 60_000);

  /* ---------------- Aarav: working right now ---------------- */
  const aarav = await upsertTelegramEmployee({
    telegramId: "900001",
    name: "Aarav Sharma",
    username: "aarav",
  });
  const aaravLogin = minutesAgo(190);
  const aaravSession = await createSession({
    employeeId: aarav.id,
    loginAt: aaravLogin.toISOString(),
    workDate: dateKeyOf(aaravLogin),
    nextCheckinAt: new Date(now.getTime() + 10 * 60_000).toISOString(),
  });
  const aaravBreak = await startBreak({
    employeeId: aarav.id,
    sessionId: aaravSession.id,
    startedAt: minutesAgo(95).toISOString(),
  });
  await endBreak(aaravBreak.id, minutesAgo(70).toISOString());
  await updateSession(aaravSession.id, { break_seconds: 25 * 60 });

  const aaravTask = await createTask({
    employeeId: aarav.id,
    sessionId: aaravSession.id,
    title: "Payment gateway integration",
  });
  await store.run("UPDATE tasks SET progress = ?, created_at = ? WHERE id = ?", [
    65,
    minutesAgo(180).toISOString(),
    aaravTask.id,
  ]);
  await updateSession(aaravSession.id, { current_task_id: aaravTask.id });

  const aaravUpdates: Array<[number, "work" | "task_start" | "progress" | "continue", string, number | null]> = [
    [190, "work", "Attendance started", null],
    [180, "task_start", "Payment gateway integration", null],
    [150, "progress", "Razorpay webhook signature verification is working, moving to refunds", 40],
    [120, "continue", `Continuing: Payment gateway integration`, 40],
    [90, "progress", "Refund flow implemented and tested in staging", 55],
    [40, "progress", "Settlement reconciliation mostly done, pending edge cases", 65],
  ];
  for (const [minutes, type, message, progress] of aaravUpdates) {
    await addUpdate({
      employeeId: aarav.id,
      sessionId: aaravSession.id,
      taskId: aaravTask.id,
      type,
      message,
      progress,
      source: type === "progress" ? "text" : "system",
      createdAt: minutesAgo(minutes).toISOString(),
    });
  }

  /* ---------------- Priya: on break ---------------- */
  const priya = await upsertTelegramEmployee({
    telegramId: "900002",
    name: "Priya Nair",
    username: "priya",
  });
  const priyaLogin = minutesAgo(125);
  const priyaSession = await createSession({
    employeeId: priya.id,
    loginAt: priyaLogin.toISOString(),
    workDate: dateKeyOf(priyaLogin),
    nextCheckinAt: new Date(now.getTime() + 20 * 60_000).toISOString(),
  });
  const priyaTask = await createTask({
    employeeId: priya.id,
    sessionId: priyaSession.id,
    title: "Design system audit",
  });
  await store.run("UPDATE tasks SET progress = ? WHERE id = ?", [40, priyaTask.id]);
  await updateSession(priyaSession.id, {
    current_task_id: priyaTask.id,
    status: "on_break",
  });
  await startBreak({
    employeeId: priya.id,
    sessionId: priyaSession.id,
    startedAt: minutesAgo(15).toISOString(),
  });
  await addUpdate({
    employeeId: priya.id,
    sessionId: priyaSession.id,
    taskId: priyaTask.id,
    type: "work",
    message: "Attendance started",
    source: "system",
    createdAt: priyaLogin.toISOString(),
  });
  await addUpdate({
    employeeId: priya.id,
    sessionId: priyaSession.id,
    taskId: priyaTask.id,
    type: "task_start",
    message: "Design system audit",
    source: "text",
    createdAt: minutesAgo(120).toISOString(),
  });
  await addUpdate({
    employeeId: priya.id,
    sessionId: priyaSession.id,
    taskId: priyaTask.id,
    type: "progress",
    message: "Catalogued 42 components, 9 have inconsistent spacing tokens",
    progress: 40,
    source: "voice",
    createdAt: minutesAgo(35).toISOString(),
  });
  await addUpdate({
    employeeId: priya.id,
    sessionId: priyaSession.id,
    type: "break",
    message: "Break started",
    source: "system",
    createdAt: minutesAgo(15).toISOString(),
  });

  /* ---------------- Rohan: closed with a missing check-in ---------------- */
  const rohan = await upsertTelegramEmployee({
    telegramId: "900003",
    name: "Rohan Verma",
    username: "rohan",
  });
  const rohanLogin = minutesAgo(425);
  const rohanLogout = minutesAgo(75);
  const rohanSession = await createSession({
    employeeId: rohan.id,
    loginAt: rohanLogin.toISOString(),
    workDate: dateKeyOf(rohanLogin),
    nextCheckinAt: null,
  });
  const rohanTask = await createTask({
    employeeId: rohan.id,
    sessionId: rohanSession.id,
    title: "Customer onboarding emails",
  });
  const rohanTask2 = await createTask({
    employeeId: rohan.id,
    sessionId: rohanSession.id,
    title: "Churn report for November",
  });
  await store.run("UPDATE tasks SET status = 'switched', closed_at = ? WHERE id = ?", [
    minutesAgo(200).toISOString(),
    rohanTask.id,
  ]);
  await store.run("UPDATE tasks SET status = 'closed', progress = 100, closed_at = ? WHERE id = ?", [
    rohanLogout.toISOString(),
    rohanTask2.id,
  ]);
  const rohanBreak = await startBreak({
    employeeId: rohan.id,
    sessionId: rohanSession.id,
    startedAt: minutesAgo(300).toISOString(),
  });
  await endBreak(rohanBreak.id, minutesAgo(270).toISOString());
  await updateSession(rohanSession.id, {
    status: "ended",
    logout_at: rohanLogout.toISOString(),
    break_seconds: 30 * 60,
  });
  const rohanUpdates: Array<[number, "work" | "task_start" | "progress" | "switch" | "missing" | "end", string, number | null]> = [
    [425, "work", "Attendance started", null],
    [420, "task_start", "Customer onboarding emails", null],
    [360, "progress", "Drafted the first three onboarding emails", 45],
    [240, "switch", "Churn report for November", null],
    [180, "progress", "Pulled churn data for all paid plans", 60],
    [135, "missing", `No update received for the ${formatTime(minutesAgo(135).toISOString())} IST check-in.`, null],
    [75, "end", "Attendance closed", null],
  ];
  for (const [minutes, type, message, progress] of rohanUpdates) {
    await addUpdate({
      employeeId: rohan.id,
      sessionId: rohanSession.id,
      taskId: type === "switch" ? rohanTask2.id : rohanTask.id,
      type,
      message,
      progress,
      source: type === "missing" ? "system" : "text",
      status: type === "missing" ? "missing" : "answered",
      createdAt: minutesAgo(minutes).toISOString(),
    });
  }

  /* ---------------- Sneha: not checked in today, history yesterday ---------------- */
  const sneha = await upsertTelegramEmployee({
    telegramId: "900004",
    name: "Sneha Iyer",
    username: "sneha",
  });
  const snehaLogin = yesterdayAt(9, 30);
  const snehaLogout = yesterdayAt(18, 10);
  const snehaSession = await createSession({
    employeeId: sneha.id,
    loginAt: snehaLogin.toISOString(),
    workDate: yesterday,
    nextCheckinAt: null,
  });
  const snehaTask = await createTask({
    employeeId: sneha.id,
    sessionId: snehaSession.id,
    title: "Quarterly SEO content plan",
  });
  await store.run("UPDATE tasks SET status = 'closed', progress = 100, closed_at = ? WHERE id = ?", [
    snehaLogout.toISOString(),
    snehaTask.id,
  ]);
  const snehaBreak = await startBreak({
    employeeId: sneha.id,
    sessionId: snehaSession.id,
    startedAt: yesterdayAt(13, 0).toISOString(),
  });
  await endBreak(snehaBreak.id, yesterdayAt(13, 45).toISOString());
  await updateSession(snehaSession.id, {
    status: "ended",
    logout_at: snehaLogout.toISOString(),
    break_seconds: 45 * 60,
  });
  const snehaUpdates: Array<[Date, "work" | "task_start" | "progress" | "end", string, number | null]> = [
    [snehaLogin, "work", "Attendance started", null],
    [yesterdayAt(9, 35), "task_start", "Quarterly SEO content plan", null],
    [yesterdayAt(12, 30), "progress", "Keyword gap analysis finished for all four pillars", 50],
    [yesterdayAt(16, 30), "progress", "Draft calendar ready for review", 85],
    [snehaLogout, "end", "Attendance closed", null],
  ];
  for (const [at, type, message, progress] of snehaUpdates) {
    await addUpdate({
      employeeId: sneha.id,
      sessionId: snehaSession.id,
      taskId: snehaTask.id,
      type,
      message,
      progress,
      source: "text",
      createdAt: at.toISOString(),
    });
  }

  const worked = (logout: Date, login: Date, breakSeconds: number) =>
    minutesBetween(login, logout) - Math.round(breakSeconds / 60);

  console.log(`✓ Seeded demo data into ${store.label}`);
  console.log(
    `  Aarav Sharma — working, 65% on payments (${worked(now, aaravLogin, 25 * 60)} min net)`,
  );
  console.log("  Priya Nair — on break since 15 minutes ago");
  console.log(
    `  Rohan Verma — day closed, 1 missing check-in (${worked(rohanLogout, rohanLogin, 30 * 60)} min net)`,
  );
  console.log(
    `  Sneha Iyer — not checked in today, yesterday ${worked(snehaLogout, snehaLogin, 45 * 60)} min`,
  );
  await store.close();
}

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});
