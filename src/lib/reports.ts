import {
  getBreaksBetween,
  getBreaksForSession,
  getEmployee,
  getSessionsBetween,
  getSessionsForEmployee,
  getTasksByIds,
  getTasksForSessions,
  getUpdatesBetween,
  getUpdatesForEmployee,
  listEmployees,
} from "./db/queries";
import {
  dateKeyOf,
  dayBounds,
  minutesBetween,
  monthBounds,
  workedMinutes,
} from "./time";
import type {
  Employee,
  WorkBreak,
  WorkSession,
  WorkTask,
  WorkUpdate,
} from "./types";

export type EmployeeStatus = "working" | "on_break" | "finished" | "not_checked_in";

export interface DailyRow {
  employee: Employee;
  session: WorkSession | null;
  sessionsToday: WorkSession[];
  task: WorkTask | null;
  status: EmployeeStatus;
  loginAt: string | null;
  logoutAt: string | null;
  workedMinutes: number;
  breakMinutes: number;
  updateCount: number;
  missingCount: number;
  blockerCount: number;
  lastUpdate: WorkUpdate | null;
  lastMessage: string | null;
  progress: number | null;
  taskCount: number;
}

export interface DailyReport {
  dateKey: string;
  generatedAt: string;
  rows: DailyRow[];
  sessions: WorkSession[];
  updates: WorkUpdate[];
  breaks: WorkBreak[];
  tasks: WorkTask[];
  totals: {
    employees: number;
    working: number;
    onBreak: number;
    finished: number;
    notCheckedIn: number;
    missingUpdates: number;
    workedMinutes: number;
    breakMinutes: number;
    updates: number;
  };
}

function statusOf(session: WorkSession | null): EmployeeStatus {
  if (!session) return "not_checked_in";
  if (session.status === "active") return "working";
  if (session.status === "on_break") return "on_break";
  return "finished";
}

function breakMinutesFor(
  sessions: WorkSession[],
  breaks: WorkBreak[],
  now: Date,
): number {
  const sessionIds = new Set(sessions.map((session) => session.id));
  const stored = sessions.reduce(
    (total, session) => total + (session.break_seconds ?? 0),
    0,
  );
  const open = breaks
    .filter(
      (entry) =>
        sessionIds.has(entry.session_id) &&
        !entry.ended_at,
    )
    .reduce(
      (total, entry) =>
        total + Math.max(0, minutesBetween(entry.started_at, now)),
      0,
    );
  return Math.round(stored / 60) + open;
}

function workedMinutesFor(
  sessions: WorkSession[],
  breaks: WorkBreak[],
  now: Date,
): number {
  return sessions.reduce((total, session) => {
    const openBreak = breaks
      .filter((entry) => entry.session_id === session.id && !entry.ended_at)
      .reduce(
        (sum, entry) => sum + Math.max(0, minutesBetween(entry.started_at, now)),
        0,
      );
    return (
      total +
      workedMinutes({
        loginAt: session.login_at,
        logoutAt: session.logout_at,
        breakSeconds: session.break_seconds,
        now,
      }) -
      openBreak
    );
  }, 0);
}

export async function getDailyReport(
  dateKey: string,
  now: Date = new Date(),
): Promise<DailyReport> {
  const { start, end } = dayBounds(dateKey);
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const [employees, sessions, updates, breaks] = await Promise.all([
    listEmployees(),
    getSessionsBetween(dateKey, dateKey),
    getUpdatesBetween(startIso, endIso),
    getBreaksBetween(startIso, endIso),
  ]);

  const tasks = await getTasksForSessions(sessions.map((session) => session.id));
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const updatesBySession = new Map<string, WorkUpdate[]>();
  for (const update of updates) {
    const list = updatesBySession.get(update.session_id) ?? [];
    list.push(update);
    updatesBySession.set(update.session_id, list);
  }
  const breaksBySession = new Map<string, WorkBreak[]>();
  for (const entry of breaks) {
    const list = breaksBySession.get(entry.session_id) ?? [];
    list.push(entry);
    breaksBySession.set(entry.session_id, list);
  }

  const rows: DailyRow[] = employees.map((employee) => {
    const employeeSessions = sessions
      .filter((session) => session.employee_id === employee.id)
      .sort((a, b) => (a.login_at < b.login_at ? 1 : -1));
    const primary =
      employeeSessions.find(
        (session) => session.status === "active" || session.status === "on_break",
      ) ??
      employeeSessions[0] ??
      null;

    const sessionIds = new Set(employeeSessions.map((session) => session.id));
    const employeeUpdates = updates
      .filter((update) => update.employee_id === employee.id)
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    const employeeBreaks = breaks.filter((entry) => sessionIds.has(entry.session_id));
    const employeeTasks = tasks.filter((task) => sessionIds.has(task.session_id));
    const lastUpdate =
      employeeUpdates.find((update) => update.type !== "missing") ??
      employeeUpdates[0] ??
      null;

    return {
      employee,
      session: primary,
      sessionsToday: employeeSessions,
      task: primary?.current_task_id
        ? (taskById.get(primary.current_task_id) ?? null)
        : null,
      status: statusOf(primary),
      loginAt: primary?.login_at ?? null,
      logoutAt: primary?.logout_at ?? null,
      workedMinutes: workedMinutesFor(employeeSessions, employeeBreaks, now),
      breakMinutes: breakMinutesFor(employeeSessions, employeeBreaks, now),
      updateCount: employeeUpdates.filter((update) => update.status === "answered")
        .length,
      missingCount: employeeUpdates.filter((update) => update.type === "missing")
        .length,
      blockerCount: employeeUpdates.filter((update) => update.type === "blocker")
        .length,
      lastUpdate,
      lastMessage: lastUpdate?.message ?? null,
      progress: primary?.current_task_id
        ? (taskById.get(primary.current_task_id)?.progress ?? null)
        : null,
      taskCount: employeeTasks.length,
    };
  });

  rows.sort((a, b) => {
    const order: Record<EmployeeStatus, number> = {
      working: 0,
      on_break: 1,
      finished: 2,
      not_checked_in: 3,
    };
    const delta = order[a.status] - order[b.status];
    return delta !== 0 ? delta : a.employee.name.localeCompare(b.employee.name);
  });

  const totals = {
    employees: employees.length,
    working: rows.filter((row) => row.status === "working").length,
    onBreak: rows.filter((row) => row.status === "on_break").length,
    finished: rows.filter((row) => row.status === "finished").length,
    notCheckedIn: rows.filter((row) => row.status === "not_checked_in").length,
    missingUpdates: rows.reduce((total, row) => total + row.missingCount, 0),
    workedMinutes: rows.reduce((total, row) => total + row.workedMinutes, 0),
    breakMinutes: rows.reduce((total, row) => total + row.breakMinutes, 0),
    updates: updates.filter((update) => update.status === "answered").length,
  };

  return {
    dateKey,
    generatedAt: now.toISOString(),
    rows,
    sessions,
    updates,
    breaks,
    tasks,
    totals,
  };
}

export interface MonthlyRow {
  employee: Employee;
  daysWorked: number;
  sessionCount: number;
  workedMinutes: number;
  breakMinutes: number;
  taskCount: number;
  updateCount: number;
  missingCount: number;
  blockerCount: number;
}

export interface MonthlyDayRow {
  dateKey: string;
  employee: Employee;
  loginAt: string | null;
  logoutAt: string | null;
  workedMinutes: number;
  breakMinutes: number;
  taskCount: number;
  updateCount: number;
  missingCount: number;
}

export interface MonthlyReport {
  monthKey: string;
  startKey: string;
  endKey: string;
  generatedAt: string;
  rows: MonthlyRow[];
  days: MonthlyDayRow[];
  updates: WorkUpdate[];
  totals: {
    employees: number;
    workedMinutes: number;
    breakMinutes: number;
    missingUpdates: number;
    updates: number;
  };
}

export async function getMonthlyReport(
  monthKey: string,
  now: Date = new Date(),
): Promise<MonthlyReport> {
  const { start, end, days: monthDays } = monthBounds(monthKey);
  const startKey = dateKeyOf(start);
  const endKey = monthDays[monthDays.length - 1] ?? startKey;
  const rangeStart = start.toISOString();
  const rangeEnd = end.toISOString();

  const [employees, sessions, updates, breaks] = await Promise.all([
    listEmployees(),
    getSessionsBetween(startKey, endKey),
    getUpdatesBetween(rangeStart, rangeEnd),
    getBreaksBetween(rangeStart, rangeEnd),
  ]);
  const tasks = await getTasksForSessions(sessions.map((session) => session.id));
  const taskCountBySession = new Map<string, number>();
  for (const task of tasks) {
    taskCountBySession.set(
      task.session_id,
      (taskCountBySession.get(task.session_id) ?? 0) + 1,
    );
  }

  const updateBySession = new Map<string, WorkUpdate[]>();
  for (const update of updates) {
    const list = updateBySession.get(update.session_id) ?? [];
    list.push(update);
    updateBySession.set(update.session_id, list);
  }
  const breaksBySession = new Map<string, WorkBreak[]>();
  for (const entry of breaks) {
    const list = breaksBySession.get(entry.session_id) ?? [];
    list.push(entry);
    breaksBySession.set(entry.session_id, list);
  }

  const rows: MonthlyRow[] = employees.map((employee) => {
    const employeeSessions = sessions.filter(
      (session) => session.employee_id === employee.id,
    );
    const employeeUpdates = updates.filter(
      (update) => update.employee_id === employee.id,
    );
    const days = new Set(employeeSessions.map((session) => session.work_date));
    return {
      employee,
      daysWorked: days.size,
      sessionCount: employeeSessions.length,
      workedMinutes: workedMinutesFor(employeeSessions, breaks, now),
      breakMinutes: breakMinutesFor(employeeSessions, breaks, now),
      taskCount: employeeSessions.reduce(
        (total, session) => total + (taskCountBySession.get(session.id) ?? 0),
        0,
      ),
      updateCount: employeeUpdates.filter((update) => update.status === "answered")
        .length,
      missingCount: employeeUpdates.filter((update) => update.type === "missing")
        .length,
      blockerCount: employeeUpdates.filter((update) => update.type === "blocker")
        .length,
    };
  });

  const dayMap = new Map<string, MonthlyDayRow>();
  for (const session of sessions) {
    const employee = employees.find((entry) => entry.id === session.employee_id);
    if (!employee) continue;
    const key = `${session.employee_id}:${session.work_date}`;
    const existing = dayMap.get(key);
    const sessionUpdates = updateBySession.get(session.id) ?? [];
    const sessionBreaks = breaksBySession.get(session.id) ?? [];
    const net = workedMinutesFor([session], sessionBreaks, now);
    const breakMinutes = breakMinutesFor([session], sessionBreaks, now);
    const missing = sessionUpdates.filter((update) => update.type === "missing").length;
    const answered = sessionUpdates.filter((update) => update.status === "answered").length;
    if (existing) {
      existing.workedMinutes += net;
      existing.breakMinutes += breakMinutes;
      existing.taskCount += taskCountBySession.get(session.id) ?? 0;
      existing.updateCount += answered;
      existing.missingCount += missing;
      existing.loginAt = existing.loginAt && existing.loginAt < session.login_at
        ? existing.loginAt
        : session.login_at;
      existing.logoutAt = session.logout_at ?? existing.logoutAt;
    } else {
      dayMap.set(key, {
        dateKey: session.work_date,
        employee,
        loginAt: session.login_at,
        logoutAt: session.logout_at,
        workedMinutes: net,
        breakMinutes,
        taskCount: taskCountBySession.get(session.id) ?? 0,
        updateCount: answered,
        missingCount: missing,
      });
    }
  }

  const days = [...dayMap.values()].sort((a, b) =>
    a.dateKey === b.dateKey
      ? a.employee.name.localeCompare(b.employee.name)
      : a.dateKey < b.dateKey
        ? -1
        : 1,
  );

  return {
    monthKey,
    startKey,
    endKey,
    generatedAt: now.toISOString(),
    rows,
    days,
    updates,
    totals: {
      employees: employees.length,
      workedMinutes: rows.reduce((total, row) => total + row.workedMinutes, 0),
      breakMinutes: rows.reduce((total, row) => total + row.breakMinutes, 0),
      missingUpdates: rows.reduce((total, row) => total + row.missingCount, 0),
      updates: rows.reduce((total, row) => total + row.updateCount, 0),
    },
  };
}

export interface EmployeeHistory {
  employee: Employee;
  today: DailyRow | null;
  sessions: WorkSession[];
  updates: WorkUpdate[];
  breaks: WorkBreak[];
  tasks: WorkTask[];
  openSession: WorkSession | null;
  openTask: WorkTask | null;
}

export async function getEmployeeHistory(
  employeeId: string,
  now: Date = new Date(),
): Promise<EmployeeHistory | null> {
  const employee = await getEmployee(employeeId);
  if (!employee) return null;

  const [sessions, updates, daily] = await Promise.all([
    getSessionsForEmployee(employeeId, 40),
    getUpdatesForEmployee(employeeId, 120),
    getDailyReport(dateKeyOf(now), now),
  ]);

  const sessionIds = sessions.map((session) => session.id);
  const [tasks, breaks] = await Promise.all([
    sessionIds.length > 0
      ? getTasksForSessions(sessionIds)
      : Promise.resolve([] as WorkTask[]),
    sessionIds.length > 0
      ? Promise.all(sessionIds.map((id) => getBreaksForSession(id))).then((all) =>
          all.flat(),
        )
      : Promise.resolve([] as WorkBreak[]),
  ]);

  const openSession =
    sessions.find(
      (session) => session.status === "active" || session.status === "on_break",
    ) ?? null;

  const openTask = openSession?.current_task_id
    ? ((await getTasksByIds([openSession.current_task_id]))[0] ?? null)
    : null;

  return {
    employee,
    today: daily.rows.find((row) => row.employee.id === employeeId) ?? null,
    sessions,
    updates,
    breaks,
    tasks,
    openSession,
    openTask,
  };
}

