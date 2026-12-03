import Link from "next/link";
import { redirect } from "next/navigation";
import { AutoSubmitForm } from "@/components/auto-submit-form";
import { getAdminSession } from "@/lib/auth";
import { Card, EmptyState, PageHeader, StatCard } from "@/components/ui";
import { getDailyReport, getMonthlyReport } from "@/lib/reports";
import {
  currentMonthKey,
  formatDateLabel,
  formatDuration,
  formatMonthLabel,
  formatTime,
  monthKeyOf,
  todayKey,
} from "@/lib/time";

export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; month?: string }>;
}) {
  const params = await searchParams;
  const admin = await getAdminSession();
  if (!admin) redirect("/login");

  const date = params.date && DATE_RE.test(params.date) ? params.date : todayKey();
  const month =
    params.month && MONTH_RE.test(params.month) ? params.month : monthKeyOf(date);

  const [daily, monthly] = await Promise.all([
    getDailyReport(date),
    getMonthlyReport(month),
  ]);

  const dailyExport = `/api/export?type=daily&date=${encodeURIComponent(date)}`;
  const monthlyExport = `/api/export?type=monthly&month=${encodeURIComponent(month)}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        subtitle="Preview and export attendance, breaks, progress and missing updates"
        actions={
          <Link
            href="/"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Back to dashboard
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Daily hours"
          value={formatDuration(daily.totals.workedMinutes)}
          hint={formatDateLabel(date)}
        />
        <StatCard
          label="Daily missing"
          value={daily.totals.missingUpdates}
          hint="Unanswered check-ins"
        />
        <StatCard
          label="Monthly hours"
          value={formatDuration(monthly.totals.workedMinutes)}
          hint={formatMonthLabel(month)}
        />
        <StatCard
          label="Monthly missing"
          value={monthly.totals.missingUpdates}
          hint={`${monthly.rows.length} employees`}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card
          title="Daily report"
          subtitle="Pick a date, preview it, then download the Excel workbook"
          action={
            <a
              href={dailyExport}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
            >
              Download .xlsx
            </a>
          }
        >
          <AutoSubmitForm className="mb-4 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Date
              <input
                type="date"
                name="date"
                defaultValue={date}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              />
            </label>
            <input type="hidden" name="month" value={month} />
            <button
              type="submit"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Preview
            </button>
            <span className="pb-2 text-xs text-slate-400">
              {daily.updates.length} updates · {daily.sessions.length} sessions
            </span>
          </AutoSubmitForm>

          <div className="overflow-x-auto panel-scroll">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Employee</th>
                  <th className="px-3 py-2 font-semibold">Login</th>
                  <th className="px-3 py-2 font-semibold">Worked</th>
                  <th className="px-3 py-2 font-semibold">Break</th>
                  <th className="px-3 py-2 font-semibold">Missing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {daily.rows.map((row) => (
                  <tr key={row.employee.id}>
                    <td className="py-2 pr-3 text-slate-800">{row.employee.name}</td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">
                      {row.loginAt ? formatTime(row.loginAt) : "—"}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">
                      {formatDuration(row.workedMinutes)}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">
                      {formatDuration(row.breakMinutes)}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">
                      {row.missingCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {daily.rows.length === 0 && (
            <div className="mt-3">
              <EmptyState message="No employees to report" />
            </div>
          )}
        </Card>

        <Card
          title="Monthly report"
          subtitle="Aggregated hours, breaks, tasks and missing updates"
          action={
            <a
              href={monthlyExport}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
            >
              Download .xlsx
            </a>
          }
        >
          <AutoSubmitForm className="mb-4 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Month
              <input
                type="month"
                name="month"
                defaultValue={month}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              />
            </label>
            <input type="hidden" name="date" value={date} />
            <button
              type="submit"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Preview
            </button>
            <span className="pb-2 text-xs text-slate-400">
              {monthly.days.length} employee-days
            </span>
          </AutoSubmitForm>

          <div className="overflow-x-auto panel-scroll">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Employee</th>
                  <th className="px-3 py-2 font-semibold">Days</th>
                  <th className="px-3 py-2 font-semibold">Hours</th>
                  <th className="px-3 py-2 font-semibold">Break</th>
                  <th className="px-3 py-2 font-semibold">Missing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthly.rows.map((row) => (
                  <tr key={row.employee.id}>
                    <td className="py-2 pr-3 text-slate-800">{row.employee.name}</td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">
                      {row.daysWorked}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">
                      {formatDuration(row.workedMinutes)}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">
                      {formatDuration(row.breakMinutes)}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">
                      {row.missingCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <p className="text-xs text-slate-400">
        Workbooks include a summary sheet, a daily breakdown, every session, every
        break and the full update log (including missing check-ins). Defaults:{" "}
        <Link href={`/reports?date=${todayKey()}&month=${currentMonthKey()}`} className="text-blue-600 hover:underline">
          today
        </Link>{" "}
        · {formatMonthLabel(currentMonthKey())}.
      </p>
    </div>
  );
}
