import { redirect } from "next/navigation";
import { AutoSubmitForm } from "@/components/auto-submit-form";
import { CopyButton } from "@/components/copy-button";
import { Card, PageHeader } from "@/components/ui";
import { getAdminSession } from "@/lib/auth";
import { listNotes, listProjects } from "@/lib/db/queries";
import { getDailyReport } from "@/lib/reports";
import { buildDailyUpdate } from "@/lib/update-builder";
import { formatDateLabel, todayKey } from "@/lib/time";

export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function UpdatePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const params = await searchParams;
  const admin = await getAdminSession();
  if (!admin) redirect("/login");

  const date =
    params.date && DATE_RE.test(params.date) ? params.date : todayKey();

  const [report, notes, projects] = await Promise.all([
    getDailyReport(date),
    listNotes(500),
    listProjects(),
  ]);
  const text = buildDailyUpdate(report, notes, projects, date);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily update builder"
        subtitle="A clean, copy-ready update built from real tracker data — no noise"
        actions={<CopyButton text={text} />}
      />

      <Card title="Day" subtitle="Pick the date to build the update for">
        <AutoSubmitForm className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Date
            </span>
            <input
              type="date"
              name="date"
              defaultValue={date}
              className="mt-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </label>
        </AutoSubmitForm>
      </Card>

      <Card
        title={`Preview — ${formatDateLabel(date)}`}
        subtitle="Exactly what gets copied"
        padded={false}
      >
        <pre className="whitespace-pre-wrap px-5 py-4 font-mono text-[13px] leading-6 text-slate-800">
          {text}
        </pre>
      </Card>
    </div>
  );
}
