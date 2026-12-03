import { redirect } from "next/navigation";
import { Badge, Card, PageHeader } from "@/components/ui";
import { getAdminSession } from "@/lib/auth";
import { listProjects } from "@/lib/db/queries";
import { formatDateTime } from "@/lib/time";
import { createProjectAction, toggleProjectAction } from "./actions";

export const dynamic = "force-dynamic";

const ERROR_MESSAGES: Record<string, string> = {
  name: "Give the project a name (max 80 characters).",
  duplicate: "A project with that name already exists.",
};

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const params = await searchParams;
  const admin = await getAdminSession();
  if (!admin) redirect("/login");

  const projects = await listProjects();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        subtitle="Employees tag their tasks with these via /project in the bot"
      />

      {params.saved && (
        <p className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
          Project added.
        </p>
      )}
      {params.error && (
        <p className="rounded-lg bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
          {ERROR_MESSAGES[params.error] ?? "Could not save the project."}
        </p>
      )}

      <Card title="Add a project">
        <form action={createProjectAction} className="flex flex-wrap items-end gap-3">
          <label className="block flex-1 min-w-60">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Project name
            </span>
            <input
              name="name"
              required
              maxLength={80}
              placeholder="e.g. GCX, xOneGo, WorkTrack"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            Add project
          </button>
        </form>
      </Card>

      <Card title={`All projects (${projects.length})`} padded={false}>
        {projects.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">
            No projects yet. Add one above — employees pick it in the bot with{" "}
            <code>/project</code>.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {projects.map((project) => (
              <li
                key={project.id}
                className="flex items-center justify-between gap-3 px-5 py-3"
              >
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {project.name}
                  </span>
                  <Badge tone={project.active ? "success" : "neutral"}>
                    {project.active ? "active" : "archived"}
                  </Badge>
                  <span className="text-xs text-slate-400">
                    added {formatDateTime(project.created_at)}
                  </span>
                </div>
                <form action={toggleProjectAction}>
                  <input type="hidden" name="id" value={project.id} />
                  <input
                    type="hidden"
                    name="active"
                    value={project.active ? "1" : "0"}
                  />
                  <button
                    type="submit"
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    {project.active ? "Archive" : "Reactivate"}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
