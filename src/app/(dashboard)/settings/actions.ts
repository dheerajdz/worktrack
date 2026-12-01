"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { saveSettings } from "@/lib/settings";
import { parseClock } from "@/lib/time";

export async function updateSettingsAction(formData: FormData) {
  const session = await getAdminSession();
  if (!session) redirect("/login");

  const interval = Number(formData.get("reminderIntervalMinutes"));
  const grace = Number(formData.get("graceMinutes"));
  const workStart = String(formData.get("workStart") ?? "");
  const workEnd = String(formData.get("workEnd") ?? "");
  const remindersEnabled = formData.get("remindersEnabled") === "on";

  if (!Number.isFinite(interval) || interval < 1 || interval > 240) {
    redirect("/settings?error=interval");
  }
  if (!Number.isFinite(grace) || grace < 0 || grace > 180) {
    redirect("/settings?error=grace");
  }
  if (parseClock(workStart) === null || parseClock(workEnd) === null) {
    redirect("/settings?error=hours");
  }

  await saveSettings({
    reminderIntervalMinutes: Math.round(interval),
    graceMinutes: Math.round(grace),
    workStart,
    workEnd,
    remindersEnabled,
  });

  revalidatePath("/settings");
  revalidatePath("/");
  redirect("/settings?saved=1");
}
