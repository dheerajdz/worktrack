import type { DailyReport } from "./reports";
import type { NoteWithAuthor, WorkTask, WorkUpdate } from "./types";
import { dateKeyOf, formatDateLabel, formatDuration, formatTime } from "./time";

/**
 * Builds a clean, copy-paste-ready daily update from real tracker data.
 * Rules (from Dheeraj's template): tight bullets, no filler, empty sections
 * are skipped entirely, and nothing is ever invented.
 */

function taskLine(task: WorkTask): string {
  const progress =
    task.progress !== null ? ` — ${task.progress}%` : "";
  return `- ${task.title}${progress}`;
}

function updateLine(update: WorkUpdate): string {
  const message = (update.message ?? "").replace(/\s+/g, " ").trim();
  return `- ${formatTime(update.created_at)} — ${message || update.type}`;
}

export function buildDailyUpdate(
  report: DailyReport,
  notes: NoteWithAuthor[],
  dateKey: string,
): string {
  const lines: string[] = [];
  lines.push(`Daily Update — ${formatDateLabel(dateKey)}`);
  lines.push("");

  const { totals } = report;
  lines.push("TEAM");
  lines.push(
    `- ${totals.employees} tracked · ${totals.working} working · ${totals.finished} closed · ${totals.notCheckedIn} no check-in`,
  );
  lines.push(
    `- ${formatDuration(totals.workedMinutes)} worked · ${totals.updates} updates · ${totals.missingUpdates} missed check-ins`,
  );

  const dayNotes = notes.filter(
    (note) => dateKeyOf(note.created_at) === dateKey,
  );

  for (const row of report.rows) {
    if (!row.session) continue; // no check-in → skip (keeps noise out)

    lines.push("");
    lines.push(row.employee.name.toUpperCase());

    const tasks = report.tasks.filter(
      (task) => task.employee_id === row.employee.id,
    );
    const updates = report.updates
      .filter((update) => update.employee_id === row.employee.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    const employeeNotes = dayNotes.filter(
      (note) => note.employee_id === row.employee.id,
    );

    const done = tasks.filter(
      (task) => task.status === "closed" || task.progress === 100,
    );
    const inProgress = tasks.filter(
      (task) => task.status !== "closed" && task.progress !== 100,
    );
    const blockers = updates.filter((update) => update.type === "blocker");
    const plainUpdates = updates.filter(
      (update) =>
        update.type !== "blocker" &&
        (update.message ?? "").trim().length > 0,
    );

    if (done.length > 0) {
      lines.push("Done");
      for (const task of done) lines.push(taskLine(task));
    }
    if (inProgress.length > 0) {
      lines.push("In progress");
      for (const task of inProgress) lines.push(taskLine(task));
    }
    if (blockers.length > 0) {
      lines.push("Blockers");
      for (const update of blockers) lines.push(updateLine(update));
    }
    if (plainUpdates.length > 0) {
      lines.push("Updates");
      for (const update of plainUpdates) lines.push(updateLine(update));
    }
    if (employeeNotes.length > 0) {
      lines.push("Notes");
      for (const note of employeeNotes) {
        lines.push(`- ${note.title}: ${note.content.replace(/\s+/g, " ").trim()}`);
      }
    }

    const timeBits = [
      `${formatDuration(row.workedMinutes)} worked`,
      row.breakMinutes > 0 ? `${formatDuration(row.breakMinutes)} break` : null,
      row.missingCount > 0 ? `${row.missingCount} missed check-ins` : null,
    ].filter(Boolean);
    lines.push(`Time: ${timeBits.join(" · ")}`);
  }

  // Admin notes not linked to any employee still belong in the day summary.
  const unlinked = dayNotes.filter((note) => note.employee_id === null);
  if (unlinked.length > 0) {
    lines.push("");
    lines.push("GENERAL NOTES");
    for (const note of unlinked) {
      lines.push(`- ${note.title}: ${note.content.replace(/\s+/g, " ").trim()}`);
    }
  }

  return lines.join("\n");
}
