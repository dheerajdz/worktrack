"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  {
    href: "/",
    label: "Dashboard",
    icon: (
      <path
        d="M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6v-9h-6v9Zm0-16v5h6V4h-6Z"
        strokeWidth="1.5"
      />
    ),
  },
  {
    href: "/reports",
    label: "Reports",
    icon: (
      <path
        d="M5 19V9m7 10V5m7 14v-6"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    ),
  },
  {
    href: "/update",
    label: "Daily Update",
    icon: (
      <path
        d="M8 5h8M8 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2M9 12l2 2 4-4"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
  },
  {
    href: "/projects",
    label: "Projects",
    icon: (
      <path
        d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
  },
  {
    href: "/notes",
    label: "Notes",
    icon: (
      <path
        d="M6 3h9l4 4v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm8 0v5h5M9 12h6M9 16h6"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
  },
  {
    href: "/settings",
    label: "Settings",
    icon: (
      <path
        d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8-3a8 8 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a8 8 0 0 0-2-1.2L15 2H9l-.5 2.6a8 8 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a8 8 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a8 8 0 0 0 2 1.2L9 22h6l.5-2.6a8 8 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.06-.4.1-.8.1-1.2Z"
        strokeWidth="1.3"
      />
    ),
  },
];

function NavLinks({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();
  return (
    <nav
      className={
        mobile
          ? "flex items-center gap-1 overflow-x-auto"
          : "mt-6 flex flex-1 flex-col gap-1 px-3"
      }
    >
      {NAV.map((item) => {
        const active =
          item.href === "/"
            ? pathname === "/" || pathname.startsWith("/employees")
            : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={
              mobile
                ? `flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${
                    active
                      ? "bg-slate-800 text-white"
                      : "text-slate-300 hover:bg-slate-800/60"
                  }`
                : `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    active
                      ? "bg-white/10 text-white shadow-sm ring-1 ring-inset ring-white/10"
                      : "text-slate-300 hover:bg-white/5 hover:text-white"
                  }`
            }
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              className="h-4 w-4"
              aria-hidden
            >
              {item.icon}
            </svg>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-sm font-bold text-white shadow-lg shadow-blue-900/30">
        WT
      </span>
      <div className="leading-tight">
        <p className="text-sm font-semibold text-white">WorkTrack</p>
        <p className="text-[11px] text-slate-400">Employee operations</p>
      </div>
    </div>
  );
}

function SignOutButton({ compact = false }: { compact?: boolean }) {
  return (
    <form action="/api/auth/logout" method="post">
      <button
        type="submit"
        className={
          compact
            ? "rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            : "flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700/70 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
        }
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          className="h-3.5 w-3.5"
          aria-hidden
        >
          <path
            d="M15 12H4m0 0 3-3m-3 3 3 3m5-9h6a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-6"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
        Sign out
      </button>
    </form>
  );
}

export default function Sidebar({ adminEmail }: { adminEmail: string }) {
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col bg-slate-900 lg:flex">
        <div className="px-5 pt-6">
          <Brand />
        </div>
        <NavLinks />
        <div className="border-t border-slate-800 p-3">
          <div className="mb-2 px-1">
            <p className="truncate text-[11px] font-medium text-slate-300">
              {adminEmail}
            </p>
            <p className="text-[10px] text-slate-500">Administrator</p>
          </div>
          <SignOutButton />
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900 lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <Brand />
          <SignOutButton compact />
        </div>
        <div className="px-2 pb-2">
          <NavLinks mobile />
        </div>
      </header>
    </>
  );
}
