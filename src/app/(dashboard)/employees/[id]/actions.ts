"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { setEmployeeCheckinMode } from "@/lib/db/queries";
import type { CheckinMode } from "@/lib/types";

export async function setCheckinModeAction(formData: FormData) {
  const session = await getAdminSession();
  if (!session) redirect("/login");

  const employeeId = String(formData.get("employeeId") ?? "").trim();
  const mode = String(formData.get("mode") ?? "") as CheckinMode;
  if (!employeeId || (mode !== "interval" && mode !== "halves")) {
    redirect(`/employees/${employeeId}`);
  }

  await setEmployeeCheckinMode(employeeId, mode);

  revalidatePath(`/employees/${employeeId}`);
  revalidatePath("/");
  redirect(`/employees/${employeeId}?saved=mode`);
}
