import ExcelJS from "exceljs";
import {
  dateKeyOf,
  formatDateLabel,
  formatDateTime,
  formatMonthLabel,
  formatTime,
} from "./time";
import type { DailyReport, MonthlyReport } from "./reports";
import type { WorkUpdate } from "./types";

const BRAND = "0F172A";
const ACCENT = "1D4ED8";

function styleHeader(row: ExcelJS.Row) {
  row.height = 22;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: BRAND },
    };
    cell.alignment = { vertical: "middle", horizontal: "left" };
    cell.border = {
      bottom: { style: "thin", color: { argb: ACCENT } },
    };
  });
}

function styleTitle(sheet: ExcelJS.Worksheet, title: string, subtitle: string) {
  sheet.mergeCells("A1:E1");
  const titleCell = sheet.getCell("A1");
  titleCell.value = title;
  titleCell.font = { bold: true, size: 16, color: { argb: BRAND } };
  sheet.getRow(1).height = 24;

  sheet.mergeCells("A2:E2");
  const subtitleCell = sheet.getCell("A2");
  subtitleCell.value = subtitle;
  subtitleCell.font = { size: 10, color: { argb: "64748B" } };
}

function applyTableStyle(sheet: ExcelJS.Worksheet, headerRowNumber: number) {
  const header = sheet.getRow(headerRowNumber);
  styleHeader(header);
  sheet.views = [{ state: "frozen", ySplit: headerRowNumber }];
}

function updateLabel(update: WorkUpdate): string {
  const labels: Record<string, string> = {
    work: "Attendance start",
    task_start: "Task start",
    progress: "Progress",
    continue: "Continue task",
    switch: "Task switch",
    blocker: "Blocker",
    note: "Manual update",
    break: "Break",
    resume: "Resume",
    end: "Logout",
    missing: "Missing update",
  };
  return labels[update.type] ?? update.type;
}

const UPDATE_HEADERS = [
  "Date (IST)",
  "Time (IST)",
  "Employee",
  "Type",
  "Status",
  "Source",
  "Task",
  "Progress %",
  "Message",
];

function addUpdatesSheet(
  workbook: ExcelJS.Workbook,
  updates: WorkUpdate[],
  title: string,
  employeeNames: Map<string, string>,
  taskTitles: Map<string, string>,
  subtitle: string,
) {
  const sheet = workbook.addWorksheet("Updates", {
    views: [{ state: "frozen", ySplit: 4 }],
  });
  styleTitle(sheet, title, subtitle);
  const header = sheet.getRow(4);
  header.values = UPDATE_HEADERS;

  const ordered = [...updates].sort((a, b) =>
    a.created_at < b.created_at ? 1 : -1,
  );
  ordered.forEach((update, index) => {
    const row = sheet.getRow(5 + index);
    row.values = [
      formatDateLabel(dateKeyOf(update.created_at)),
      formatTime(update.created_at),
      employeeNames.get(update.employee_id) ?? "—",
      updateLabel(update),
      update.status === "missing" ? "Missing" : "Answered",
      update.source,
      update.task_id ? (taskTitles.get(update.task_id) ?? "—") : "—",
      update.progress ?? "",
      update.message ?? "",
    ];
    if (index % 2 === 1) {
      row.eachCell((cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "F8FAFC" },
        };
      });
    }
    row.getCell(9).alignment = { wrapText: true, vertical: "top" };
  });

  sheet.columns = [
    { width: 14 },
    { width: 11 },
    { width: 22 },
    { width: 17 },
    { width: 11 },
    { width: 10 },
    { width: 30 },
    { width: 11 },
    { width: 60 },
  ];
  applyTableStyle(sheet, 4);
}

const HOURS = "0.00";

export async function buildDailyWorkbook(report: DailyReport): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "WorkTrack";
  workbook.created = new Date();

  const summary = workbook.addWorksheet("Summary");
  styleTitle(
    summary,
    `Daily work report · ${formatDateLabel(report.dateKey)}`,
    `Generated ${formatDateTime(report.generatedAt)} IST · All times Asia/Kolkata`,
  );
  summary.getRow(4).values = [
    "Employee",
    "Status",
    "Login",
    "Logout",
    "Worked (h)",
    "Break (h)",
    "Tasks",
    "Updates",
    "Missing",
    "Blockers",
    "Current task",
    "Progress %",
  ];

  report.rows.forEach((row, index) => {
    const sheetRow = summary.getRow(5 + index);
    sheetRow.values = [
      row.employee.name,
      row.status === "not_checked_in"
        ? "Not checked in"
        : row.status === "on_break"
          ? "On break"
          : row.status === "working"
            ? "Working"
            : "Finished",
      row.loginAt ? formatTime(row.loginAt) : "—",
      row.logoutAt ? formatTime(row.logoutAt) : row.status === "working" ? "Open" : "—",
      Number((row.workedMinutes / 60).toFixed(2)),
      Number((row.breakMinutes / 60).toFixed(2)),
      row.taskCount,
      row.updateCount,
      row.missingCount,
      row.blockerCount,
      row.task?.title ?? "—",
      row.progress ?? "",
    ];
    sheetRow.getCell(5).numFmt = HOURS;
    sheetRow.getCell(6).numFmt = HOURS;
  });

  summary.columns = [
    { width: 24 },
    { width: 15 },
    { width: 10 },
    { width: 10 },
    { width: 11 },
    { width: 10 },
    { width: 8 },
    { width: 9 },
    { width: 9 },
    { width: 9 },
    { width: 38 },
    { width: 11 },
  ];
  applyTableStyle(summary, 4);

  const sessionsSheet = workbook.addWorksheet("Sessions");
  styleTitle(sessionsSheet, "Attendance sessions", "One row per login session");
  sessionsSheet.getRow(4).values = [
    "Employee",
    "Date",
    "Login",
    "Logout",
    "Status",
    "Break (min)",
    "Net worked (h)",
  ];
  const employeeNames = new Map(
    report.rows.map((row) => [row.employee.id, row.employee.name]),
  );
  report.sessions.forEach((session, index) => {
    const row = sessionsSheet.getRow(5 + index);
    const net = Math.max(
      0,
      Math.round(
        ((session.logout_at ? new Date(session.logout_at).getTime() : Date.now()) -
          new Date(session.login_at).getTime()) /
          60_000,
      ) - Math.round(session.break_seconds / 60),
    );
    row.values = [
      employeeNames.get(session.employee_id) ?? "—",
      session.work_date,
      formatTime(session.login_at),
      session.logout_at ? formatTime(session.logout_at) : "Open",
      session.status === "on_break" ? "On break" : session.status,
      Math.round(session.break_seconds / 60),
      Number((net / 60).toFixed(2)),
    ];
    row.getCell(7).numFmt = HOURS;
  });
  sessionsSheet.columns = [
    { width: 24 },
    { width: 13 },
    { width: 10 },
    { width: 10 },
    { width: 12 },
    { width: 12 },
    { width: 14 },
  ];
  applyTableStyle(sessionsSheet, 4);

  const breaksSheet = workbook.addWorksheet("Breaks");
  styleTitle(breaksSheet, "Breaks", "Break start / end times");
  breaksSheet.getRow(4).values = ["Employee", "Date", "Start", "End", "Minutes"];
  report.breaks.forEach((entry, index) => {
    const row = breaksSheet.getRow(5 + index);
    row.values = [
      employeeNames.get(entry.employee_id) ?? "—",
      entry.started_at.slice(0, 10),
      formatTime(entry.started_at),
      entry.ended_at ? formatTime(entry.ended_at) : "Open",
      Math.round(entry.seconds / 60),
    ];
  });
  breaksSheet.columns = [
    { width: 24 },
    { width: 13 },
    { width: 10 },
    { width: 10 },
    { width: 10 },
  ];
  applyTableStyle(breaksSheet, 4);

  const taskTitles = new Map(report.tasks.map((task) => [task.id, task.title]));
  addUpdatesSheet(
    workbook,
    report.updates,
    `Work updates · ${formatDateLabel(report.dateKey)}`,
    employeeNames,
    taskTitles,
    "Every saved update and every missing check-in, with timestamps",
  );

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer as ArrayBuffer);
}

export async function buildMonthlyWorkbook(
  report: MonthlyReport,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "WorkTrack";
  workbook.created = new Date();

  const employeeNames = new Map(
    report.rows.map((row) => [row.employee.id, row.employee.name]),
  );

  const summary = workbook.addWorksheet("Summary");
  styleTitle(
    summary,
    `Monthly work report · ${formatMonthLabel(report.monthKey)}`,
    `Generated ${formatDateTime(report.generatedAt)} IST · All times Asia/Kolkata`,
  );
  summary.getRow(4).values = [
    "Employee",
    "Days worked",
    "Sessions",
    "Worked (h)",
    "Break (h)",
    "Avg day (h)",
    "Tasks",
    "Updates",
    "Missing",
    "Blockers",
  ];
  report.rows.forEach((row, index) => {
    const sheetRow = summary.getRow(5 + index);
    sheetRow.values = [
      row.employee.name,
      row.daysWorked,
      row.sessionCount,
      Number((row.workedMinutes / 60).toFixed(2)),
      Number((row.breakMinutes / 60).toFixed(2)),
      row.daysWorked > 0
        ? Number((row.workedMinutes / 60 / row.daysWorked).toFixed(2))
        : 0,
      row.taskCount,
      row.updateCount,
      row.missingCount,
      row.blockerCount,
    ];
    sheetRow.getCell(4).numFmt = HOURS;
    sheetRow.getCell(5).numFmt = HOURS;
    sheetRow.getCell(6).numFmt = HOURS;
  });
  summary.columns = [
    { width: 24 },
    { width: 12 },
    { width: 10 },
    { width: 12 },
    { width: 10 },
    { width: 12 },
    { width: 8 },
    { width: 9 },
    { width: 9 },
    { width: 9 },
  ];
  applyTableStyle(summary, 4);

  const daily = workbook.addWorksheet("Daily");
  styleTitle(daily, "Daily breakdown", "One row per employee per day");
  daily.getRow(4).values = [
    "Date",
    "Employee",
    "Login",
    "Logout",
    "Worked (h)",
    "Break (min)",
    "Tasks",
    "Updates",
    "Missing",
  ];
  report.days.forEach((row, index) => {
    const sheetRow = daily.getRow(5 + index);
    sheetRow.values = [
      row.dateKey,
      row.employee.name,
      row.loginAt ? formatTime(row.loginAt) : "—",
      row.logoutAt ? formatTime(row.logoutAt) : "Open",
      Number((row.workedMinutes / 60).toFixed(2)),
      row.breakMinutes,
      row.taskCount,
      row.updateCount,
      row.missingCount,
    ];
    sheetRow.getCell(5).numFmt = HOURS;
  });
  daily.columns = [
    { width: 13 },
    { width: 24 },
    { width: 10 },
    { width: 10 },
    { width: 12 },
    { width: 12 },
    { width: 8 },
    { width: 9 },
    { width: 9 },
  ];
  applyTableStyle(daily, 4);

  const taskTitles = new Map<string, string>();
  addUpdatesSheet(
    workbook,
    report.updates,
    `Work updates · ${formatMonthLabel(report.monthKey)}`,
    employeeNames,
    taskTitles,
    `${report.updates.length} saved updates and missing check-ins`,
  );

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer as ArrayBuffer);
}
