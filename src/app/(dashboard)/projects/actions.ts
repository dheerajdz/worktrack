"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { createProject, setProjectActive } from "@/lib/db/queries";

async function requireAdmin() {
  const session = await getAdminSession();
  if (!session) redirect("/login");
  return session;
}

export async function createProjectAction(formData: FormData) {
  await requireAdmin();

  const name = String(formData.get("name") ?? "").trim();
  if (!name || name.length > 80) redirect("/projects?error=name");

  try {
    await createProject(name);
  } catch {
    redirect("/projects?error=duplicate");
  }

  revalidatePath("/projects");
  redirect("/projects?saved=1");
}

export async function toggleProjectAction(formData: FormData) {
  await requireAdmin();

  const id = String(formData.get("id") ?? "").trim();
  const active = String(formData.get("active") ?? "") === "1";
  if (id) await setProjectActive(id, !active);

  revalidatePath("/projects");
  redirect("/projects");
}
