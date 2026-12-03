import { redirect } from "next/navigation";
import { updateSettingsAction } from "./actions";
import { getAdminSession } from "@/lib/auth";
import { Badge, Card, PageHeader } from "@/components/ui";
import { aiConfigured } from "@/lib/ai";
import { databaseLabel } from "@/lib/db/executor";
import { getSettings } from "@/lib/settings";
import { TIME_ZONE } from "@/lib/time";

export const dynamic = "force-dynamic";

const ERROR_MESSAGES: Record<string, string> = {
  interval: "Reminder interval must be between 1 and 240 minutes.",
  grace: "Grace period must be between 0 and 180 minutes.",
  hours: "Working hours must use the HH:MM format.",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const params = await searchParams;
  const admin = await getAdminSession();
  if (!admin) redirect("/login");

  const [settings, dbLabel] = await Promise.all([getSettings(), databaseLabel()]);
  const telegramReady = Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
  const adminReady = Boolean(
    process.env.ADMIN_EMAIL?.trim() && process.env.ADMIN_PASSWORD?.trim(),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        subtitle="Reminder cadence, working hours and environment status"
      />

      {params.saved && (
        <p className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
          Settings saved. The bot picks them up on its next scheduler tick.
        </p>
      )}
      {params.error && (
        <p className="rounded-lg bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
          {ERROR_MESSAGES[params.error] ?? "Could not save settings."}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card
          title="Check-ins & working hours"
          subtitle="Stored in the database and applied by the scheduler"
          className="lg:col-span-2"
        >
          <form action={updateSettingsAction} className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Reminder interval (minutes)
                </span>
                <input
                  type="number"
                  name="reminderIntervalMinutes"
                  min={1}
                  max={240}
                  required
                  defaultValue={settings.reminderIntervalMinutes}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                />
                <span className="mt-1 block text-[11px] text-slate-400">
                  Default 30. Each check-in asks for progress and reschedules itself.
                </span>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Grace period (minutes)
                </span>
                <input
                  type="number"
                  name="graceMinutes"
                  min={0}
                  max={180}
                  required
                  defaultValue={settings.graceMinutes}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                />
                <span className="mt-1 block text-[11px] text-slate-400">
                  Time allowed before an unanswered check-in is marked Missing.
                </span>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Working hours start
                </span>
                <input
                  type="time"
                  name="workStart"
                  required
                  defaultValue={settings.workStart}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Working hours end
                </span>
                <input
                  type="time"
                  name="workEnd"
                  required
                  defaultValue={settings.workEnd}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                />
              </label>
            </div>

            <label className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
              <input
                type="checkbox"
                name="remindersEnabled"
                defaultChecked={settings.remindersEnabled}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                <span className="block text-sm font-medium text-slate-800">
                  Automatic check-ins enabled
                </span>
                <span className="block text-xs text-slate-500">
                  When disabled the scheduler keeps time but never messages employees.
                  Existing sessions stay open.
                </span>
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">
                Times are evaluated in <strong>{settings.timezone}</strong>.
              </p>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
              >
                Save settings
              </button>
            </div>
          </form>
        </Card>

        <div className="space-y-6">
          <Card title="Environment" subtitle="Secrets stay in .env — never in the UI">
            <ul className="space-y-3 text-sm">
              <li className="flex items-center justify-between gap-3">
                <span className="text-slate-600">Telegram bot token</span>
                <Badge tone={telegramReady ? "success" : "danger"}>
                  {telegramReady ? "configured" : "missing"}
                </Badge>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-slate-600">Admin credentials</span>
                <Badge tone={adminReady ? "success" : "danger"}>
                  {adminReady ? "configured" : "missing"}
                </Badge>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-slate-600">AI processing</span>
                <Badge tone={aiConfigured() ? "success" : "neutral"}>
                  {aiConfigured() ? "enabled" : "optional, off"}
                </Badge>
              </li>
              <li className="flex items-start justify-between gap-3">
                <span className="text-slate-600">Database</span>
                <Badge tone="brand">{dbLabel}</Badge>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-slate-600">Timezone</span>
                <Badge tone="neutral">{TIME_ZONE}</Badge>
              </li>
            </ul>
          </Card>

          <Card title="Run order" subtitle="Two processes, both local">
            <ol className="space-y-2 text-xs text-slate-600">
              <li>
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">npm run bot</code>{" "}
                — long polling + scheduler
              </li>
              <li>
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">npm run dev</code>{" "}
                — dashboard at localhost:3000
              </li>
              <li className="pt-1 text-slate-400">
                The bot must be running for check-ins; the dashboard only reads data.
              </li>
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}
