"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { createNote, deleteNote, updateNote } from "@/lib/db/queries";

const MAX_TITLE = 120;
const MAX_CONTENT = 4000;

async function requireAdmin() {
  const session = await getAdminSession();
  if (!session) redirect("/login");
  return session;
}

export async function createNoteAction(formData: FormData) {
  await requireAdmin();

  const title = String(formData.get("title") ?? "").trim();
  const content = String(formData.get("content") ?? "").trim();
  const employeeId = String(formData.get("employeeId") ?? "").trim() || null;

  if (!title || title.length > MAX_TITLE) redirect("/notes?error=title");
  if (!content || content.length > MAX_CONTENT) redirect("/notes?error=content");

  await createNote({
    employeeId,
    title,
    content,
    source: "dashboard",
  });

  revalidatePath("/notes");
  redirect("/notes?saved=1");
}

export async function updateNoteAction(formData: FormData) {
  await requireAdmin();

  const id = String(formData.get("id") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const content = String(formData.get("content") ?? "").trim();

  if (!id) redirect("/notes");
  if (!title || title.length > MAX_TITLE) redirect(`/notes?error=title`);
  if (!content || content.length > MAX_CONTENT) redirect(`/notes?error=content`);

  await updateNote(id, { title, content });

  revalidatePath("/notes");
  redirect("/notes?saved=1");
}

export async function deleteNoteAction(formData: FormData) {
  await requireAdmin();

  const id = String(formData.get("id") ?? "").trim();
  if (id) await deleteNote(id);

  revalidatePath("/notes");
  redirect("/notes?deleted=1");
}
