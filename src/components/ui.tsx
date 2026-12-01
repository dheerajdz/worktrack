import Link from "next/link";
import type { ReactNode } from "react";
import type { EmployeeStatus } from "@/lib/reports";

export function Card({
  title,
  subtitle,
  action,
  children,
  className = "",
  padded = true,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section
      className={`rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${className}`}
    >
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            {title && (
              <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
            )}
          </div>
          {action}
        </header>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

const toneStyles = {
  neutral: "bg-slate-50 text-slate-700 ring-slate-200",
  brand: "bg-blue-50 text-blue-700 ring-blue-200",
  success: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  warning: "bg-amber-50 text-amber-700 ring-amber-200",
  danger: "bg-rose-50 text-rose-700 ring-rose-200",
  info: "bg-indigo-50 text-indigo-700 ring-indigo-200",
} as const;

export type Tone = keyof typeof toneStyles;

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: Tone;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${toneStyles[tone]}`}
    >
      {children}
    </span>
  );
}

export function StatusPill({ status }: { status: EmployeeStatus }) {
  const map: Record<
    EmployeeStatus,
    { label: string; tone: Tone; dot: string }
  > = {
    working: { label: "Working", tone: "success", dot: "bg-emerald-500" },
    on_break: { label: "On break", tone: "warning", dot: "bg-amber-500" },
    finished: { label: "Day closed", tone: "neutral", dot: "bg-slate-400" },
    not_checked_in: {
      label: "Not checked in",
      tone: "danger",
      dot: "bg-rose-400",
    },
  };
  const entry = map[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${toneStyles[entry.tone]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${entry.dot}`} />
      {entry.label}
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  accent = "brand",
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
  accent?: Tone;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {label}
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {value}
          </p>
          {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
        </div>
        {icon && (
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${toneStyles[accent]}`}
          >
            {icon}
          </span>
        )}
      </div>
    </div>
  );
}

export function ProgressBar({
  value,
  className = "",
}: {
  value: number | null;
  className?: string;
}) {
  if (value === null || value === undefined) {
    return <span className="text-xs text-slate-400">—</span>;
  }
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div className="h-1.5 w-full max-w-24 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${
            clamped >= 100 ? "bg-emerald-500" : "bg-blue-500"
          }`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="w-8 shrink-0 text-xs font-medium tabular-nums text-slate-600">
        {clamped}%
      </span>
    </div>
  );
}

export function Initials({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">
      {initials || "?"}
    </span>
  );
}

export function EmptyState({
  message,
  hint,
}: {
  message: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-200 px-6 py-10 text-center">
      <p className="text-sm font-medium text-slate-600">{message}</p>
      {hint && <p className="text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline"
    >
      {children}
    </Link>
  );
}
