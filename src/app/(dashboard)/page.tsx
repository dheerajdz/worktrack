import Link from "next/link";
import { redirect } from "next/navigation";
import AutoRefresh from "@/components/AutoRefresh";
import { getAdminSession } from "@/lib/auth";
import {
  Badge,
  Card,
  EmptyState,
  Initials,
  PageHeader,
  ProgressBar,
  StatCard,
  StatusPill,
  TextLink,
} from "@/components/ui";
import { getDailyReport } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import {
  TIME_ZONE,
  formatDateLabel,
  formatDuration,
  formatTime,
  todayKey,
} from "@/lib/time";

export const dynamic = "force-dynamic";

function icon(path: string) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className="h-4 w-4">
      <path d={path} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const TYPE_LABELS: Record<string, string> = {
  work: "Attendance",
  task_start: "Task started",
  progress: "Progress",
  continue: "Continuing task",
  switch: "Task switched",
  blocker: "Blocker",
  note: "Manual update",
  break: "Break",
  resume: "Resumed",
  end: "Logged out",
  missing: "Missing",
};

export default async function DashboardPage() {
  const admin = await getAdminSession();
  if (!admin) redirect("/login");

  const now = new Date();
  const dateKey = todayKey();
  const [report, settings] = await Promise.all([getDailyReport(dateKey, now), getSettings()]);
  const employeeNames = new Map(
    report.rows.map((row) => [row.employee.id, row.employee.name]),
  );

  const attention = [...report.updates]
    .filter((update) => update.type === "missing" || update.type === "blocker")
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, 5);

  const recent = [...report.updates]
    .filter((update) => update.status === "answered" && update.type !== "missing")
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, 6);

  const weekday = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    weekday: "long",
  }).format(now);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle={`${weekday}, ${formatDateLabel(dateKey)} · ${formatTime(now)} IST · check-ins every ${settings.reminderIntervalMinutes} min`}
        actions={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
              </span>
              Live
            </span>
            <Link
              href="/reports"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Export reports
            </Link>
          </>
        }
      />
      <AutoRefresh />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Checked in"
          value={report.totals.working + report.totals.onBreak}
          hint={`${report.totals.working} working · ${report.totals.onBreak} on break`}
          icon={icon("M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm13 10v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8")}
          accent="brand"
        />
        <StatCard
          label="Hours tracked"
          value={formatDuration(report.totals.workedMinutes)}
          hint={`${formatDuration(report.totals.breakMinutes)} on breaks`}
          icon={icon("M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-12v4l3 2")}
          accent="info"
        />
        <StatCard
          label="Missing check-ins"
          value={report.totals.missingUpdates}
          hint={report.totals.missingUpdates > 0 ? "Needs follow-up" : "All check-ins answered"}
          icon={icon("M12 9v4m0 4h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z")}
          accent={report.totals.missingUpdates > 0 ? "danger" : "success"}
        />
        <StatCard
          label="Updates today"
          value={report.totals.updates}
          hint={`${report.totals.employees} employees tracked`}
          icon={icon("M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z")}
          accent="success"
        />
      </div>

      <Card
        title="Team status"
        subtitle="Live attendance and current task for every employee"
        padded={false}
        action={<TextLink href="/reports">View reports →</TextLink>}
      >
        {report.rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              message="No employees yet"
              hint="Employees are registered automatically the first time they message the Telegram bot."
            />
          </div>
        ) : (
          <div className="overflow-x-auto panel-scroll">
            <table className="w-full min-w-[860px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-2.5 font-semibold">Employee</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Current task</th>
                  <th className="px-3 py-2.5 font-semibold">Check-in</th>
                  <th className="px-3 py-2.5 font-semibold">Worked</th>
                  <th className="px-3 py-2.5 font-semibold">Updates</th>
                  <th className="px-3 py-2.5 font-semibold">Last update</th>
                  <th className="px-5 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.rows.map((row) => (
                  <tr key={row.employee.id} className="transition hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Initials name={row.employee.name} />
                        <div className="min-w-0">
                          <Link
                            href={`/employees/${row.employee.id}`}
                            className="block truncate text-sm font-medium text-slate-900 hover:text-blue-600"
                          >
                            {row.employee.name}
                          </Link>
                          <p className="truncate text-xs text-slate-400">
                            {row.employee.username
                              ? `@${row.employee.username}`
                              : `id ${row.employee.telegram_id}`}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <StatusPill status={row.status} />
                    </td>
                    <td className="max-w-[260px] px-3 py-3">
                      <p className="truncate text-sm text-slate-700">
                        {row.task?.title ?? (
                          <span className="text-slate-400">No task recorded</span>
                        )}
                      </p>
                      <div className="mt-1">
                        <ProgressBar value={row.progress} />
                      </div>
                    </td>
                    <td className="px-3 py-3 text-sm tabular-nums text-slate-600">
                      {row.loginAt ? formatTime(row.loginAt) : "—"}
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-sm font-medium tabular-nums text-slate-800">
                        {row.session ? formatDuration(row.workedMinutes) : "—"}
                      </p>
                      {row.session && (
                        <p className="text-[11px] text-slate-400">
                          break {formatDuration(row.breakMinutes)}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm tabular-nums text-slate-700">
                          {row.updateCount}
                        </span>
                        {row.missingCount > 0 && (
                          <Badge tone="danger">{row.missingCount} missing</Badge>
                        )}
                        {row.blockerCount > 0 && (
                          <Badge tone="warning">{row.blockerCount} blocker</Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500">
                      {row.lastUpdate ? (
                        <>
                          <span className="block tabular-nums text-slate-700">
                            {formatTime(row.lastUpdate.created_at)}
                          </span>
                          <span className="block truncate">
                            {TYPE_LABELS[row.lastUpdate.type] ?? row.lastUpdate.type}
                          </span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <TextLink href={`/employees/${row.employee.id}`}>History</TextLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="Needs attention"
          subtitle="Missing check-ins and blockers recorded today"
        >
          {attention.length === 0 ? (
            <EmptyState
              message="Nothing pending"
              hint="Every check-in today has been answered."
            />
          ) : (
            <ul className="space-y-3">
              {attention.map((update) => (
                <li
                  key={update.id}
                  className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50/60 p-3"
                >
                  <Initials name={employeeNames.get(update.employee_id) ?? "?"} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-slate-800">
                        {employeeNames.get(update.employee_id) ?? "Employee"}
                      </p>
                      <Badge tone={update.type === "missing" ? "danger" : "warning"}>
                        {update.type === "missing" ? "Missing update" : "Blocker"}
                      </Badge>
                      <span className="text-[11px] tabular-nums text-slate-400">
                        {formatTime(update.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                      {update.message ?? "No detail recorded."}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Recent activity" subtitle="Latest saved updates across the team">
          {recent.length === 0 ? (
            <EmptyState
              message="No updates yet"
              hint="Activity appears as employees reply to the bot."
            />
          ) : (
            <ul className="space-y-3">
              {recent.map((update) => (
                <li key={update.id} className="flex items-start gap-3">
                  <Initials name={employeeNames.get(update.employee_id) ?? "?"} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-slate-800">
                        {employeeNames.get(update.employee_id) ?? "Employee"}
                      </p>
                      <Badge tone="info">
                        {TYPE_LABELS[update.type] ?? update.type}
                      </Badge>
                      <span className="text-[11px] tabular-nums text-slate-400">
                        {formatTime(update.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                      {update.message ?? "—"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
