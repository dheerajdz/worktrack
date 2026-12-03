import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import {
  Badge,
  Card,
  EmptyState,
  PageHeader,
  ProgressBar,
  StatCard,
  StatusPill,
} from "@/components/ui";
import { getEmployeeHistory } from "@/lib/reports";
import { setCheckinModeAction } from "./actions";
import {
  formatDateLabel,
  formatDateTime,
  formatDuration,
  formatTime,
} from "@/lib/time";

export const dynamic = "force-dynamic";

const TYPE_LABELS: Record<string, string> = {
  work: "Attendance started",
  task_start: "Task started",
  progress: "Progress update",
  continue: "Continued previous task",
  switch: "Switched task",
  blocker: "Blocker reported",
  note: "Manual update",
  break: "Break started",
  resume: "Resumed work",
  end: "Logged out",
  missing: "Missing update",
};

const TYPE_TONE: Record<
  string,
  "neutral" | "brand" | "success" | "warning" | "danger" | "info"
> = {
  missing: "danger",
  blocker: "warning",
  note: "success",
  switch: "info",
  progress: "success",
  task_start: "brand",
  break: "warning",
  resume: "success",
  end: "neutral",
  work: "brand",
  continue: "info",
};

export default async function EmployeePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const admin = await getAdminSession();
  if (!admin) redirect("/login");

  const history = await getEmployeeHistory(id);
  if (!history) notFound();

  const { employee, today, sessions, updates, tasks, openSession, openTask } =
    history;
  const netToday = today?.workedMinutes ?? 0;
  const breakToday = today?.breakMinutes ?? 0;
  const taskById = new Map(tasks.map((task) => [task.id, task]));

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/"
          className="text-xs font-medium text-slate-500 hover:text-slate-700"
        >
          ← Back to dashboard
        </Link>
        <div className="mt-3">
          <PageHeader
            title={employee.name}
            subtitle={
              employee.username
                ? `@${employee.username} · Telegram id ${employee.telegram_id}`
                : `Telegram id ${employee.telegram_id}`
            }
            actions={
              <>
                {today && <StatusPill status={today.status} />}
                <Link
                  href="/reports"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  Export reports
                </Link>
              </>
            }
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Net work today"
          value={today?.session ? formatDuration(netToday) : "—"}
          hint={today?.loginAt ? `Since ${formatTime(today.loginAt)} IST` : "Not checked in"}
        />
        <StatCard
          label="Breaks today"
          value={formatDuration(breakToday)}
          hint="Total break time today"
        />
        <StatCard
          label="Tasks today"
          value={today?.taskCount ?? 0}
          hint={openTask ? `Active: ${openTask.title}` : "No active task"}
        />
        <StatCard
          label="Missing today"
          value={today?.missingCount ?? 0}
          hint={today?.missingCount ? "Follow up with the employee" : "No missed check-ins"}
        />
      </div>

      <Card
        title="Check-in schedule"
        subtitle="How often the bot asks this employee for updates"
      >
        <form action={setCheckinModeAction} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="employeeId" value={employee.id} />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="radio"
              name="mode"
              value="interval"
              defaultChecked={employee.checkin_mode !== "halves"}
              className="accent-blue-600"
            />
            Every interval (default cadence)
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="radio"
              name="mode"
              value="halves"
              defaultChecked={employee.checkin_mode === "halves"}
              className="accent-blue-600"
            />
            Twice a day — first half &amp; second half
          </label>
          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Save
          </button>
        </form>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card
          title="Current session"
          subtitle="Live attendance state"
          className="lg:col-span-2"
        >
          {openSession ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Login
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {formatTime(openSession.login_at)} IST
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Status
                  </p>
                  <div className="mt-1">
                    <StatusPill status={openSession.status === "on_break" ? "on_break" : "working"} />
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Next check-in
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {openSession.next_checkin_at
                      ? `${formatTime(openSession.next_checkin_at)} IST`
                      : "—"}
                  </p>
                </div>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/60 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Current task
                </p>
                <p className="mt-1 text-sm font-medium text-slate-800">
                  {openTask?.title ?? "No task recorded yet"}
                </p>
                <div className="mt-2">
                  <ProgressBar value={openTask?.progress ?? null} />
                </div>
              </div>
            </div>
          ) : (
            <EmptyState
              message="No active session"
              hint="This employee is not currently checked in."
            />
          )}
        </Card>

        <Card title="Tasks" subtitle="Most recent tasks in this account">
          {tasks.length === 0 ? (
            <EmptyState message="No tasks yet" />
          ) : (
            <ul className="space-y-3">
              {[...tasks]
                .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
                .slice(0, 6)
                .map((task) => (
                  <li key={task.id} className="rounded-lg border border-slate-100 p-3">
                    <p className="text-sm font-medium text-slate-800">{task.title}</p>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <Badge
                        tone={
                          task.status === "active"
                            ? "success"
                            : task.status === "switched"
                              ? "info"
                              : "neutral"
                        }
                      >
                        {task.status}
                      </Badge>
                      <span className="text-[11px] tabular-nums text-slate-400">
                        {formatTime(task.created_at)}
                      </span>
                    </div>
                  </li>
                ))}
            </ul>
          )}
        </Card>
      </div>

      <Card
        title="Attendance history"
        subtitle="Last 40 login sessions"
        padded={false}
      >
        {sessions.length === 0 ? (
          <div className="p-5">
            <EmptyState message="No sessions yet" />
          </div>
        ) : (
          <div className="overflow-x-auto panel-scroll">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-2.5 font-semibold">Date</th>
                  <th className="px-3 py-2.5 font-semibold">Login</th>
                  <th className="px-3 py-2.5 font-semibold">Logout</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Break</th>
                  <th className="px-5 py-2.5 font-semibold">Tasks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessions.map((session) => (
                  <tr key={session.id}>
                    <td className="px-5 py-2.5 text-slate-700">
                      {formatDateLabel(session.work_date)}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600">
                      {formatTime(session.login_at)}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600">
                      {session.logout_at ? formatTime(session.logout_at) : "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge
                        tone={
                          session.status === "active"
                            ? "success"
                            : session.status === "on_break"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {session.status === "on_break" ? "on break" : session.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600">
                      {formatDuration(Math.round(session.break_seconds / 60))}
                    </td>
                    <td className="px-5 py-2.5 tabular-nums text-slate-600">
                      {tasks.filter((task) => task.session_id === session.id).length}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Update timeline" subtitle="Last 120 updates, newest first">
        {updates.length === 0 ? (
          <EmptyState message="No updates recorded" />
        ) : (
          <ol className="relative space-y-4 border-l border-slate-200 pl-5">
            {updates.slice(0, 40).map((update) => (
              <li key={update.id} className="relative">
                <span
                  className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${
                    update.type === "missing"
                      ? "bg-rose-500"
                      : update.type === "blocker"
                        ? "bg-amber-500"
                        : update.type === "progress"
                          ? "bg-emerald-500"
                          : "bg-slate-300"
                  }`}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={TYPE_TONE[update.type] ?? "neutral"}>
                    {TYPE_LABELS[update.type] ?? update.type}
                  </Badge>
                  <span className="text-[11px] tabular-nums text-slate-400">
                    {formatDateTime(update.created_at)} IST
                  </span>
                  {update.source === "voice" && <Badge tone="info">voice</Badge>}
                  {update.progress !== null && (
                    <Badge tone="brand">{update.progress}%</Badge>
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-700">
                  {update.message ?? "—"}
                </p>
                {update.task_id && taskById.get(update.task_id) && (
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Task: {taskById.get(update.task_id)?.title}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </Card>

      {!employee.active && (
        <p className="rounded-lg bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
          This employee is disabled. The bot will ignore their messages.
        </p>
      )}
    </div>
  );
}
