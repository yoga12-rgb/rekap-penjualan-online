"use client";

import { useState, type ReactNode } from "react";
import { Calendar, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { MobileFilterToggle } from "@/components/ui/MobileFilterToggle";
import {
  DATE_PRESET_LABELS,
  formatDateRangeSummary,
  type DatePresetKey,
} from "@/lib/filterPresets";
import { cn } from "@/lib/utils";

export type ActiveFilterChip = {
  key: string;
  label: string;
  value: string;
  onRemove?: () => void;
};

export type FilterBarSection = {
  label: string;
  children: ReactNode;
};

export type FilterBarAdvancedSection = {
  label: string;
  activeCount?: number;
  defaultOpen?: boolean;
  children: ReactNode;
};

export type FilterBarProps<T extends DatePresetKey = DatePresetKey> = {
  title?: string;
  from: string;
  to: string;
  presets: readonly T[];
  isPresetActive: (preset: T) => boolean;
  onSelectPreset: (preset: T) => void;
  activeChips?: ActiveFilterChip[];
  activeCount?: number;
  hasDraftChanges: boolean;
  showReset: boolean;
  loading?: boolean;
  applyDisabled?: boolean;
  onApply: () => void;
  onReset: () => void;
  extraHeaderBadge?: ReactNode;
  secondarySection?: FilterBarSection;
  advancedSection?: FilterBarAdvancedSection;
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
  children: ReactNode;
};

function FilterChipBadge({ chip }: { chip: ActiveFilterChip }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-slate-100/90 px-2.5 py-0.5 text-xs text-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
      <span className="truncate">
        <span style={{ color: "var(--muted)" }}>{chip.label}:</span>{" "}
        <strong className="font-semibold text-[color:var(--fg)]">
          {chip.value}
        </strong>
      </span>
      {chip.onRemove && (
        <button
          type="button"
          onClick={chip.onRemove}
          aria-label={`Hapus filter ${chip.label}`}
          className="ml-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-200/90 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
        >
          <X size={11} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

function FilterPresetPill<T extends DatePresetKey>({
  preset,
  active,
  onSelect,
}: {
  preset: T;
  active: boolean;
  onSelect: (preset: T) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onSelect(preset)}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
        active
          ? "border-brand bg-brand text-white hover:bg-brand/90"
          : "border-[color:var(--border)] bg-transparent text-[color:var(--fg)] hover:bg-[color:var(--hover)]",
      )}
    >
      {DATE_PRESET_LABELS[preset]}
    </button>
  );
}

export function FilterBar<T extends DatePresetKey = DatePresetKey>({
  title = "Filter",
  from,
  to,
  presets,
  isPresetActive,
  onSelectPreset,
  activeChips = [],
  activeCount,
  hasDraftChanges,
  showReset,
  loading = false,
  applyDisabled = false,
  onApply,
  onReset,
  extraHeaderBadge,
  secondarySection,
  advancedSection,
  mobileOpen: controlledMobileOpen,
  onMobileOpenChange,
  children,
}: FilterBarProps<T>) {
  const [internalMobileOpen, setInternalMobileOpen] = useState(false);
  const mobileOpen = controlledMobileOpen ?? internalMobileOpen;
  const setMobileOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === "function" ? next(mobileOpen) : next;
    if (controlledMobileOpen === undefined) {
      setInternalMobileOpen(resolved);
    }
    onMobileOpenChange?.(resolved);
  };
  const [advancedOpen, setAdvancedOpen] = useState(() =>
    Boolean(advancedSection?.defaultOpen),
  );

  const resolvedActiveCount = activeCount ?? activeChips.length;
  const dateSummary = formatDateRangeSummary(from, to);

  return (
    <div className="card min-w-0 p-3 sm:p-3.5 space-y-2.5">
      {/* Baris 1: Header & tombol aksi */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <MobileFilterToggle
            open={mobileOpen}
            onToggle={() => setMobileOpen((open) => !open)}
            activeCount={resolvedActiveCount}
            desktopTitle={title}
            loading={loading}
          />
          {extraHeaderBadge}
          {hasDraftChanges && !loading && (
            <span
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300"
              role="status"
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
                aria-hidden="true"
              />
              <span>Belum diterapkan</span>
            </span>
          )}
        </div>
        <div
          className={cn(
            "flex flex-wrap items-center gap-2 sm:w-auto",
            !mobileOpen && !hasDraftChanges && "hidden sm:flex",
          )}
        >
          {showReset && (
            <button
              type="button"
              onClick={() => {
                onReset();
                setMobileOpen(false);
              }}
              disabled={loading}
              className="btn-ghost h-8 sm:h-9 px-2.5 sm:px-3 text-xs sm:text-sm"
            >
              <X size={14} aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onApply();
              setMobileOpen(false);
            }}
            disabled={!hasDraftChanges || loading || applyDisabled}
            className="btn-primary h-8 sm:h-9 flex-1 px-3 text-xs sm:flex-none sm:text-sm font-semibold"
          >
            Terapkan Filter
          </button>
        </div>
      </div>

      {/* Baris 2: Ringkasan periode & active filter chips */}
      {(activeChips.length > 0 || !mobileOpen) && (
        <div
          className={cn(
            "flex flex-wrap items-center gap-1.5",
            activeChips.length === 0 && "sm:hidden",
          )}
        >
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 px-2.5 py-0.5 text-xs font-medium tabular-nums text-slate-700 dark:bg-slate-800/70 dark:text-slate-200",
              mobileOpen && "hidden sm:inline-flex",
            )}
          >
            <Calendar
              size={12}
              className="shrink-0 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            <span>{dateSummary}</span>
          </span>
          {activeChips.map((chip) => (
            <FilterChipBadge key={chip.key} chip={chip} />
          ))}
        </div>
      )}

      {/* Baris 3: Preset tanggal 1-klik */}
      {presets.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {presets.map((preset) => (
            <FilterPresetPill
              key={preset}
              preset={preset}
              active={isPresetActive(preset)}
              onSelect={onSelectPreset}
            />
          ))}
        </div>
      )}

      {/* Baris 4: Field input utama (+ lanjutan & saringan cepat) */}
      <div className={cn("min-w-0 space-y-2.5", !mobileOpen && "hidden sm:block")}>
        {children}

        {advancedSection && (
          <div className="space-y-2">
            <button
              type="button"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((open) => !open)}
              className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-[color:var(--hover)] hover:text-[color:var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 dark:text-slate-300"
            >
              <SlidersHorizontal size={13} aria-hidden="true" />
              <span>{advancedSection.label}</span>
              {(advancedSection.activeCount ?? 0) > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-white tabular-nums">
                  {advancedSection.activeCount}
                </span>
              )}
              <ChevronDown
                size={13}
                className={cn(
                  "transition-transform duration-150",
                  advancedOpen && "rotate-180",
                )}
                aria-hidden="true"
              />
            </button>
            {advancedOpen && (
              <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
                {advancedSection.children}
              </div>
            )}
          </div>
        )}

        {secondarySection && (
          <div className="space-y-2 rounded-xl bg-slate-50/90 p-2.5 sm:p-3 dark:bg-slate-800/45">
            <p
              className="text-[11px] font-semibold uppercase tracking-wide"
              style={{ color: "var(--muted)" }}
            >
              {secondarySection.label}
            </p>
            {secondarySection.children}
          </div>
        )}
      </div>
    </div>
  );
}
