import { Calendar, ChevronDown, Filter, SlidersHorizontal } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  DATE_PRESET_LABELS,
  STANDARD_DATE_PRESETS,
  type DatePresetKey,
} from "@/lib/filterPresets";
import { cn } from "@/lib/utils";

export function FilterBarSkeleton({
  title = "Filter",
  presets = STANDARD_DATE_PRESETS,
  fields,
  gridClassName = "sm:grid-cols-2 lg:grid-cols-4",
  advancedLabel,
}: {
  title?: string;
  presets?: readonly DatePresetKey[];
  fields: string[];
  gridClassName?: string;
  advancedLabel?: string;
}) {
  return (
    <div className="card min-w-0 p-3 sm:p-3.5 space-y-2.5" aria-hidden="true">
      {/* Baris 1: Header & tombol aksi */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold sm:hidden opacity-75"
            style={{
              borderColor: "var(--border)",
              backgroundColor: "var(--bg)",
              color: "var(--fg)",
            }}
          >
            <Filter size={14} aria-hidden="true" />
            <span>Filter</span>
            <ChevronDown size={14} aria-hidden="true" />
          </span>
          <span className="hidden sm:inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <Filter size={15} aria-hidden="true" />
            <span>{title}</span>
          </span>
        </div>
        <button
          type="button"
          className="btn-primary hidden sm:inline-flex h-9 px-3 text-xs sm:text-sm"
          disabled
        >
          Terapkan Filter
        </button>
      </div>

      {/* Baris 2: Ringkasan periode aktif (mobile) */}
      <div
        className="flex items-center gap-1.5 text-xs sm:hidden"
        style={{ color: "var(--muted)" }}
      >
        <Calendar size={13} className="shrink-0" aria-hidden="true" />
        <Skeleton className="h-3.5 w-36" />
      </div>

      {/* Baris 3: Preset tanggal */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
        {presets.map((preset) => (
          <span
            key={preset}
            className="inline-flex h-8 shrink-0 items-center rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap opacity-70"
            style={{ borderColor: "var(--border)", color: "var(--muted)" }}
          >
            {DATE_PRESET_LABELS[preset]}
          </span>
        ))}
      </div>

      {/* Baris 4: Grid input filter (desktop) */}
      <div className={cn("hidden sm:grid gap-2.5", gridClassName)}>
        {fields.map((label) => (
          <div key={label} className="min-w-0">
            <div className="label">{label}</div>
            <Skeleton className="mt-1 h-9 w-full rounded-xl" />
          </div>
        ))}
      </div>

      {/* Baris 5: Opsi lanjutan (opsional) */}
      {advancedLabel && (
        <div
          className="hidden sm:flex items-center gap-1.5 border-t pt-2.5 text-xs font-medium opacity-75"
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          <SlidersHorizontal size={13} aria-hidden="true" />
          <span>{advancedLabel}</span>
          <ChevronDown size={13} aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
