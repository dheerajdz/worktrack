import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { buildDailyWorkbook, buildMonthlyWorkbook } from "@/lib/excel";
import { getDailyReport, getMonthlyReport } from "@/lib/reports";
import { currentMonthKey, todayKey } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const type = url.searchParams.get("type") === "monthly" ? "monthly" : "daily";

  try {
    if (type === "monthly") {
      const monthParam = url.searchParams.get("month") ?? "";
      const month = MONTH_RE.test(monthParam) ? monthParam : currentMonthKey();
      const report = await getMonthlyReport(month);
      const buffer = await buildMonthlyWorkbook(report);
      return new Response(new Uint8Array(buffer), {
        headers: {
          "content-type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "content-disposition": `attachment; filename="worktrack-monthly-${month}.xlsx"`,
          "cache-control": "no-store",
        },
      });
    }

    const dateParam = url.searchParams.get("date") ?? "";
    const date = DATE_RE.test(dateParam) ? dateParam : todayKey();
    const report = await getDailyReport(date);
    const buffer = await buildDailyWorkbook(report);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "content-type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="worktrack-daily-${date}.xlsx"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    console.error("[export] failed:", error);
    return NextResponse.json({ error: "Export failed." }, { status: 500 });
  }
}

