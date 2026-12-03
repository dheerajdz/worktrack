import { redirect } from "next/navigation";
import { Badge, Card, PageHeader } from "@/components/ui";
import { getAdminSession } from "@/lib/auth";
import { listEmployees } from "@/lib/db/queries";
import { listNotes } from "@/lib/db/queries";
import { formatDateTime } from "@/lib/time";
import { createNoteAction, deleteNoteAction, updateNoteAction } from "./actions";

export const dynamic = "force-dynamic";

const ERROR_MESSAGES: Record<string, string> = {
  title: "Give the note a title (max 120 characters).",
  content: "The note needs some text (max 4000 characters).",
};

export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; deleted?: string; error?: string }>;
}) {
  const params = await searchParams;
  const admin = await getAdminSession();
  if (!admin) redirect("/login");

  const [notes, employees] = await Promise.all([listNotes(), listEmployees()]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notes"
        subtitle="Meeting notes, ideas and follow-ups — from the dashboard or the bot (/note)"
      />

      {params.saved && (
        <p className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
          Note saved.
        </p>
      )}
      {params.deleted && (
        <p className="rounded-lg bg-slate-100 px-4 py-3 text-sm font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
          Note deleted.
        </p>
      )}
      {params.error && (
        <p className="rounded-lg bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
          {ERROR_MESSAGES[params.error] ?? "Could not save the note."}
        </p>
      )}

      <Card title="Add a note" subtitle="Saved to the team notebook instantly">
        <form action={createNoteAction} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Title
              </span>
              <input
                name="title"
                required
                maxLength={120}
                placeholder="e.g. Manager call — GCX demo feedback"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Related employee (optional)
              </span>
              <select
                name="employeeId"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
              >
                <option value="">— none —</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Note
            </span>
            <textarea
              name="content"
              required
              rows={4}
              maxLength={4000}
              placeholder="Write the note here…"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              Save note
            </button>
          </div>
        </form>
      </Card>

      <Card
        title={`All notes (${notes.length})`}
        subtitle="Newest activity first"
        padded={false}
      >
        {notes.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">
            No notes yet. Add one above, or send <code>/note your text</code>{" "}
            to the Telegram bot.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {notes.map((note) => (
              <li key={note.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {note.title}
                      </h3>
                      <Badge tone={note.source === "bot" ? "info" : "brand"}>
                        {note.source === "bot" ? "via bot" : "dashboard"}
                      </Badge>
                      {note.employee_name && (
                        <Badge tone="neutral">{note.employee_name}</Badge>
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
                      {note.content}
                    </p>
                    <p className="mt-2 text-xs text-slate-400">
                      {formatDateTime(note.updated_at)}
                      {note.updated_at !== note.created_at && " (edited)"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <details className="relative">
                      <summary className="cursor-pointer list-none rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">
                        Edit
                      </summary>
                      <form
                        action={updateNoteAction}
                        className="absolute right-0 z-10 mt-2 w-80 space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-lg"
                      >
                        <input type="hidden" name="id" value={note.id} />
                        <input
                          name="title"
                          defaultValue={note.title}
                          required
                          maxLength={120}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
                        />
                        <textarea
                          name="content"
                          defaultValue={note.content}
                          required
                          rows={4}
                          maxLength={4000}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
                        />
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                          >
                            Save changes
                          </button>
                        </div>
                      </form>
                    </details>
                    <form action={deleteNoteAction}>
                      <input type="hidden" name="id" value={note.id} />
                      <button
                        type="submit"
                        className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                      >
                        Delete
                      </button>
                    </form>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
