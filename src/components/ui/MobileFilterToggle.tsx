"use client";

import { ChevronDown, Filter, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function MobileFilterToggle({
  open,
  onToggle,
  activeCount = 0,
  desktopTitle,
  loading = false,
}: {
  open: boolean;
  onToggle: () => void;
  activeCount?: number;
  desktopTitle: string;
  loading?: boolean;
}) {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
      <button
        type="button"
        className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold sm:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
        style={{
          borderColor: "var(--border)",
          backgroundColor: "var(--bg)",
          color: "var(--fg)",
        }}
        aria-expanded={open}
        onClick={onToggle}
      >
        <Filter size={14} aria-hidden="true" />
        <span>Filter</span>
        {activeCount > 0 && (
          <span className="inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">
            {activeCount}
          </span>
        )}
        <ChevronDown
          size={14}
          className={cn(
            "transition-transform duration-150",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>
      <span className="hidden sm:inline-flex sm:items-center sm:gap-2">
        <Filter size={15} aria-hidden="true" />
        <span>{desktopTitle}</span>
      </span>
      {loading && (
        <span
          className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--bg)",
          }}
        >
          <Loader2 size={13} className="animate-spin" aria-hidden="true" />
          Memuat
        </span>
      )}
    </div>
  );
}

export function MobileDateSummary({
  open,
  from,
  to,
}: {
  open: boolean;
  from: string;
  to: string;
}) {
  if (open) return null;
  return (
    <p className="text-xs sm:hidden" style={{ color: "var(--muted)" }}>
      Periode aktif:{" "}
      <strong className="text-[color:var(--fg)]">{from}</strong> s/d{" "}
      <strong className="text-[color:var(--fg)]">{to}</strong>
    </p>
  );
}
