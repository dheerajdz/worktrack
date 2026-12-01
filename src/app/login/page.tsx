import { redirect } from "next/navigation";
import LoginForm from "@/components/LoginForm";
import { getAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await getAdminSession();
  if (session) redirect("/");

  return (
    <main className="flex min-h-screen flex-col lg:flex-row">
      <section className="relative flex flex-col justify-between overflow-hidden bg-slate-900 px-8 py-10 text-white lg:w-1/2 lg:px-16 lg:py-14">
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            background:
              "radial-gradient(600px circle at 20% 10%, rgba(37,99,235,0.45), transparent 55%), radial-gradient(500px circle at 80% 90%, rgba(16,185,129,0.25), transparent 60%)",
          }}
        />
        <div className="relative">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-sm font-bold shadow-lg shadow-blue-950/40">
              WT
            </span>
            <div>
              <p className="text-sm font-semibold">WorkTrack</p>
              <p className="text-[11px] text-slate-400">Employee operations</p>
            </div>
          </div>

          <h1 className="mt-14 max-w-md text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            Know what your team is working on, every 30 minutes.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300">
            Attendance, task progress, blockers and missing updates — collected
            over Telegram and turned into a clean, exportable record.
          </p>
        </div>

        <ul className="relative mt-12 grid gap-3 text-sm text-slate-300">
          {[
            "Telegram check-ins with text and voice updates",
            "Break, resume and logout tracking with timestamps",
            "Daily and monthly Excel reports in Asia/Kolkata time",
          ].map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400 ring-1 ring-inset ring-emerald-500/30">
                <svg viewBox="0 0 20 20" fill="none" className="h-3 w-3">
                  <path
                    d="m5 10.5 3 3 7-7"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              {item}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-1 items-center justify-center bg-[#f6f7fb] px-5 py-12 sm:px-10">
        <div className="w-full max-w-sm">
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Admin sign in
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Credentials are configured in <code className="font-mono text-[12px]">.env</code>.
          </p>
          <div className="mt-7">
            <LoginForm />
          </div>
          <p className="mt-8 text-[11px] leading-relaxed text-slate-400">
            Sessions are signed, HTTP-only cookies valid for 12 hours. Employees
            never use this page — they work through the Telegram bot.
          </p>
        </div>
      </section>
    </main>
  );
}
