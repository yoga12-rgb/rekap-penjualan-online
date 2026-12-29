"use client";

import { useId, useRef, useState } from "react";
import { Gift, Percent, Store, Trophy, Users } from "lucide-react";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FilterBar, type ActiveFilterChip } from "@/components/ui/FilterBar";
import { isoToWIBDisplay } from "@/lib/date";
import {
  STANDARD_DATE_PRESETS,
  isDateRangeInvalid,
} from "@/lib/filterPresets";
import { cn, formatIDR } from "@/lib/utils";
import {
  hasActiveBundlingFilter,
  type BundlingCashierReportRow,
  type BundlingDatePreset,
  type BundlingFilter,
  type BundlingOutletReportRow,
  type BundlingPackage,
  type BundlingPackageReportRow,
  type BundlingReportData,
  type BundlingReportSubTab,
} from "./bundlingData";

type Option = { id: string; name: string };

const SUB_TAB_ORDER: readonly BundlingReportSubTab[] = [
  "cashiers",
  "outlets",
  "packages",
];

function getRankBadgeClass(index: number) {
  if (index === 0) {
    return "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200";
  }
  if (index === 1) {
    return "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100";
  }
  if (index === 2) {
    return "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200";
  }
  return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
}

function ReportKpiCard({
  label,
  value,
  subtext,
  valueClassName,
  active,
  onClick,
}: {
  label: string;
  value: string;
  subtext: string;
  valueClassName?: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "card min-w-0 p-3 sm:p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
        active
          ? "border-brand/60 dark:border-red-500/60"
          : "hover:bg-[var(--hover)]",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className="text-xs font-semibold uppercase tracking-wide"
          style={{ color: "var(--muted)" }}
        >
          {label}
        </span>
        {active && (
          <span
            className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand dark:bg-red-400"
            aria-hidden
          />
        )}
      </div>
      <div
        className={cn(
          "mt-1 text-xl sm:text-2xl font-bold tabular-nums",
          valueClassName ?? "text-slate-950 dark:text-white",
        )}
      >
        {value}
      </div>
      <div className="mt-0.5 text-xs tabular-nums" style={{ color: "var(--muted)" }}>
        {subtext}
      </div>
    </button>
  );
}

function ReportSubTabBar({
  baseId,
  activeTab,
  counts,
  onChange,
}: {
  baseId: string;
  activeTab: BundlingReportSubTab;
  counts: Record<BundlingReportSubTab, number>;
  onChange: (next: BundlingReportSubTab) => void;
}) {
  const tabRefs = useRef<
    Partial<Record<BundlingReportSubTab, HTMLButtonElement | null>>
  >({});

  const items: Array<{
    key: BundlingReportSubTab;
    label: string;
    icon: typeof Trophy;
  }> = [
    { key: "cashiers", label: "Leaderboard Kasir", icon: Trophy },
    { key: "outlets", label: "Per Outlet", icon: Store },
    { key: "packages", label: "Per Jenis Paket", icon: Percent },
  ];

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) {
    let nextIndex = currentIndex;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % SUB_TAB_ORDER.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (currentIndex - 1 + SUB_TAB_ORDER.length) % SUB_TAB_ORDER.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = SUB_TAB_ORDER.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const targetKey = SUB_TAB_ORDER[nextIndex];
    onChange(targetKey);
    tabRefs.current[targetKey]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label="Bagian Laporan Bundling"
      className="flex items-center gap-1 overflow-x-auto border-b px-2 pt-1.5 sm:px-4"
      style={{ borderColor: "var(--border)" }}
    >
      {items.map((item, index) => {
        const Icon = item.icon;
        const active = activeTab === item.key;
        return (
          <button
            key={item.key}
            ref={(el) => {
              tabRefs.current[item.key] = el;
            }}
            id={`${baseId}-tab-${item.key}`}
            type="button"
            role="tab"
            tabIndex={active ? 0 : -1}
            aria-selected={active}
            aria-controls={`${baseId}-panel-${item.key}`}
            onClick={() => onChange(item.key)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={cn(
              "inline-flex min-h-[44px] shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/60",
              active
                ? "border-brand text-slate-950 dark:border-red-400 dark:text-white"
                : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200",
            )}
          >
            <Icon size={15} className="shrink-0" aria-hidden />
            <span>{item.label}</span>
            <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold leading-none text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
              {counts[item.key].toLocaleString("id-ID")}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function CashierLeaderboardPanel({
  role,
  rows,
  onGoToInput,
}: {
  role: "super_admin" | "kasir";
  rows: BundlingCashierReportRow[];
  onGoToInput: () => void;
}) {
  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h2 className="text-base font-bold flex items-center gap-2 text-slate-950 dark:text-white">
            <Trophy
              size={17}
              className="text-amber-600 dark:text-amber-400"
              aria-hidden
            />
            Penjualan &amp; Potongan per Kasir
          </h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
            Jumlah paket bundling terjual dan total potongan tiap kasir pada
            periode terpilih.
          </p>
        </div>
        <button
          type="button"
          className="btn-outline h-8 px-2.5 text-xs shrink-0"
          onClick={onGoToInput}
        >
          <Gift size={13} aria-hidden />
          Catat Penjualan
        </button>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          embedded
          icon={Trophy}
          title="Belum ada penjualan bundling di periode ini"
          description="Mulai catat penjualan bundling di tab Input & Riwayat atau ubah rentang filter."
          action={
            <button type="button" className="btn-primary" onClick={onGoToInput}>
              Catat Penjualan Bundling
            </button>
          }
        />
      ) : (
        <>
          <div className="space-y-2 sm:hidden">
            {rows.map((row, idx) => (
              <div
                key={row.cashierId}
                className="rounded-xl bg-slate-50/90 p-3 space-y-2 dark:bg-slate-800/45"
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                      getRankBadgeClass(idx),
                    )}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-sm text-slate-950 dark:text-white truncate">
                        {row.cashierName}
                      </span>
                      {!row.isActive && (
                        <span
                          className="inline-flex items-center gap-1 text-[11px] font-medium"
                          style={{ color: "var(--muted)" }}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-slate-400 dark:bg-slate-500"
                            aria-hidden
                          />
                          Nonaktif
                        </span>
                      )}
                    </div>
                    <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                      {row.outletName} · {row.entriesCount}x input
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold text-sm tabular-nums text-slate-950 dark:text-white">
                      {row.totalQty.toLocaleString("id-ID")} paket
                    </div>
                    <div className="text-xs font-bold text-red-700 dark:text-red-400 tabular-nums">
                      {formatIDR(Number(row.totalDiscount || 0))}
                    </div>
                  </div>
                </div>
                {row.packageBreakdown.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {row.packageBreakdown.map((item) => (
                      <span
                        key={item.packageId}
                        className="badge text-[11px] tabular-nums"
                      >
                        {item.packageName}: {item.qty}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="hidden sm:block overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th className="w-12">#</th>
                  <th>Nama Kasir</th>
                  {role === "super_admin" && <th>Outlet</th>}
                  <th className="text-right">Jumlah Paket</th>
                  <th className="text-right">Total Potongan</th>
                  <th>Rincian Paket</th>
                  <th className="text-right">Terakhir Input</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={row.cashierId}>
                    <td>
                      <span
                        className={cn(
                          "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                          getRankBadgeClass(idx),
                        )}
                      >
                        {idx + 1}
                      </span>
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        <span>{row.cashierName}</span>
                        {!row.isActive && (
                          <span
                            className="inline-flex items-center gap-1 text-xs font-medium"
                            style={{ color: "var(--muted)" }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-slate-400 dark:bg-slate-500"
                              aria-hidden
                            />
                            Nonaktif
                          </span>
                        )}
                      </div>
                      <div
                        className="text-xs tabular-nums"
                        style={{ color: "var(--muted)" }}
                      >
                        {row.entriesCount}x input
                      </div>
                    </td>
                    {role === "super_admin" && <td>{row.outletName}</td>}
                    <td className="text-right font-bold tabular-nums">
                      {row.totalQty.toLocaleString("id-ID")}
                    </td>
                    <td className="text-right font-bold text-red-700 dark:text-red-400 tabular-nums whitespace-nowrap">
                      {formatIDR(Number(row.totalDiscount || 0))}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {row.packageBreakdown.map((item) => (
                          <span
                            key={item.packageId}
                            className="badge text-[11px] tabular-nums"
                          >
                            {item.packageName}: {item.qty}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="text-right text-xs tabular-nums whitespace-nowrap">
                      {row.lastSoldAt ? isoToWIBDisplay(row.lastSoldAt) : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function OutletReportPanel({ rows }: { rows: BundlingOutletReportRow[] }) {
  const maxQty = Math.max(1, ...rows.map((r) => r.totalQty));

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="text-base font-bold flex items-center gap-2 text-slate-950 dark:text-white">
          <Store size={17} aria-hidden />
          Penjualan &amp; Potongan per Outlet
        </h2>
        <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
          Total paket terjual, potongan diberikan, dan keaktifan kasir di tiap
          outlet.
        </p>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          embedded
          icon={Store}
          title="Belum ada data outlet"
          description="Tidak ada outlet pada cakupan filter saat ini."
        />
      ) : (
        <>
          <div className="space-y-2 sm:hidden">
            {rows.map((row) => {
              const ratio = Math.min(100, (row.totalQty / maxQty) * 100);
              return (
                <div
                  key={row.outletId}
                  className="rounded-xl bg-slate-50/90 p-3 space-y-2 dark:bg-slate-800/45"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-950 dark:text-white truncate">
                        {row.outletName}
                      </div>
                      <div
                        className="mt-0.5 inline-flex items-center gap-1 text-xs tabular-nums"
                        style={{ color: "var(--muted)" }}
                      >
                        <Users size={12} aria-hidden />
                        <span>
                          {row.activeCashiersInPeriod}/{row.totalActiveCashiers}{" "}
                          kasir aktif
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold tabular-nums text-slate-950 dark:text-white">
                        {row.totalQty.toLocaleString("id-ID")} paket
                      </div>
                      <div className="text-xs font-bold tabular-nums text-red-700 dark:text-red-400">
                        {formatIDR(Number(row.totalDiscount || 0))}
                      </div>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/90 dark:bg-slate-700/70">
                    <div
                      className="h-full rounded-full bg-brand/75 dark:bg-red-400/80"
                      style={{
                        width: `${Math.max(ratio, row.totalQty ? 4 : 0)}%`,
                      }}
                    />
                  </div>
                  {row.packageBreakdown.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {row.packageBreakdown.map((item) => (
                        <span
                          key={item.packageId}
                          className="badge text-[11px] tabular-nums"
                        >
                          {item.packageName}: {item.qty}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Belum ada penjualan bundling
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="hidden sm:block overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Outlet</th>
                  <th className="w-48 text-right">Paket</th>
                  <th className="text-right">Total Potongan</th>
                  <th className="text-right">Kasir</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const ratio = Math.min(100, (row.totalQty / maxQty) * 100);
                  return (
                    <tr key={row.outletId}>
                      <td>
                        <div className="font-semibold">{row.outletName}</div>
                        {row.packageBreakdown.length > 0 ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {row.packageBreakdown.map((item) => (
                              <span
                                key={item.packageId}
                                className="badge text-[11px] tabular-nums"
                              >
                                {item.packageName}: {item.qty}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div
                            className="text-xs"
                            style={{ color: "var(--muted)" }}
                          >
                            Belum ada penjualan bundling
                          </div>
                        )}
                      </td>
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-2.5">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200/90 dark:bg-slate-700/70">
                            <div
                              className="h-full rounded-full bg-brand/75 dark:bg-red-400/80"
                              style={{
                                width: `${Math.max(ratio, row.totalQty ? 4 : 0)}%`,
                              }}
                            />
                          </div>
                          <span className="min-w-[2.5rem] font-bold tabular-nums">
                            {row.totalQty.toLocaleString("id-ID")}
                          </span>
                        </div>
                      </td>
                      <td className="text-right font-bold text-red-700 dark:text-red-400 tabular-nums whitespace-nowrap">
                        {formatIDR(Number(row.totalDiscount || 0))}
                      </td>
                      <td className="text-right tabular-nums whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <Users size={12} aria-hidden />
                          {row.activeCashiersInPeriod}/{row.totalActiveCashiers}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function PackageReportPanel({
  rows,
  totalQty,
}: {
  rows: BundlingPackageReportRow[];
  totalQty: number;
}) {
  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="text-base font-bold flex items-center gap-2 text-slate-950 dark:text-white">
          <Percent size={17} aria-hidden />
          Rekap per Jenis Paket Bundling
        </h2>
        <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
          Paket promo paling diminati beserta akumulasi potongannya.
        </p>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          embedded
          icon={Percent}
          title="Belum ada paket bundling"
          description="Tambahkan paket bundling di tab Kelola."
        />
      ) : (
        <>
          <div className="space-y-2 sm:hidden">
            {rows.map((row) => {
              const share =
                totalQty > 0 ? Math.round((row.totalQty / totalQty) * 100) : 0;
              return (
                <div
                  key={row.packageId}
                  className="rounded-xl bg-slate-50/90 p-3 space-y-2 dark:bg-slate-800/45"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-sm text-slate-950 dark:text-white">
                        <span>{row.packageName}</span>
                        {!row.isActive && (
                          <span
                            className="inline-flex items-center gap-1 text-[11px] font-medium"
                            style={{ color: "var(--muted)" }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-slate-400 dark:bg-slate-500"
                              aria-hidden
                            />
                            Nonaktif
                          </span>
                        )}
                      </div>
                      <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                        {row.entriesCount}x input · {share}% porsi
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold tabular-nums text-slate-950 dark:text-white">
                        {row.totalQty.toLocaleString("id-ID")} terjual
                      </div>
                      <div className="text-xs font-bold tabular-nums text-red-700 dark:text-red-400">
                        {formatIDR(Number(row.totalDiscount || 0))}
                      </div>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/90 dark:bg-slate-700/70">
                    <div
                      className="h-full rounded-full bg-brand/75 dark:bg-red-400/80"
                      style={{
                        width: `${Math.max(share, row.totalQty ? 4 : 0)}%`,
                      }}
                    />
                  </div>
                  <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                    Potongan/paket: {formatIDR(Number(row.discountAmount || 0))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden sm:block overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Nama Paket</th>
                  <th className="text-right">Potongan</th>
                  <th className="text-right">Terjual</th>
                  <th className="text-right">Total Potongan</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const share =
                    totalQty > 0
                      ? Math.round((row.totalQty / totalQty) * 100)
                      : 0;
                  return (
                    <tr key={row.packageId}>
                      <td>
                        <div className="flex flex-wrap items-center gap-2 font-semibold">
                          <span>{row.packageName}</span>
                          {!row.isActive && (
                            <span
                              className="inline-flex items-center gap-1 text-xs font-medium"
                              style={{ color: "var(--muted)" }}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full bg-slate-400 dark:bg-slate-500"
                                aria-hidden
                              />
                              Nonaktif
                            </span>
                          )}
                        </div>
                        <div
                          className="text-xs tabular-nums"
                          style={{ color: "var(--muted)" }}
                        >
                          {row.entriesCount}x input · {share}% porsi
                        </div>
                      </td>
                      <td className="text-right text-xs whitespace-nowrap tabular-nums">
                        {formatIDR(Number(row.discountAmount || 0))}
                      </td>
                      <td className="text-right font-bold tabular-nums">
                        {row.totalQty.toLocaleString("id-ID")}
                      </td>
                      <td className="text-right font-bold text-red-700 dark:text-red-400 tabular-nums whitespace-nowrap">
                        {formatIDR(Number(row.totalDiscount || 0))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export function BundlingReportTab({
  role,
  outlets,
  packages,
  report,
  loadError,
  filter,
  draftFilter,
  filterPending,
  onDraftChange,
  onApplyFilter,
  onApplyPatch,
  onResetFilter,
  onSelectPreset,
  isPresetActive,
  onReload,
  onGoToInput,
}: {
  role: "super_admin" | "kasir";
  outlets: Option[];
  packages: BundlingPackage[];
  report: BundlingReportData;
  loadError: string | null;
  filter: BundlingFilter;
  draftFilter: BundlingFilter;
  filterPending: boolean;
  onDraftChange: (key: "from" | "to" | "outlet" | "pkg", value: string) => void;
  onApplyFilter: () => void;
  onApplyPatch: (patch: Partial<BundlingFilter>) => void;
  onResetFilter: () => void;
  onSelectPreset: (preset: BundlingDatePreset) => void;
  isPresetActive: (preset: BundlingDatePreset) => boolean;
  onReload: () => void;
  onGoToInput: () => void;
}) {
  const baseId = useId();
  const outletFilterId = useId();
  const packageFilterId = useId();
  const [activeSubTab, setActiveSubTab] =
    useState<BundlingReportSubTab>("cashiers");

  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet ||
    draftFilter.pkg !== filter.pkg;
  const showReset = hasActiveBundlingFilter(filter) || hasDraftChanges;
  const activeExtraFilterCount = [
    Boolean(filter.outlet),
    Boolean(filter.pkg),
  ].filter(Boolean).length;

  const { summary, byCashier, byOutlet, byPackage } = report;

  return (
    <div className="space-y-4">
      <FilterBar
        title="Filter Laporan Bundling"
        from={filter.from}
        to={filter.to}
        presets={STANDARD_DATE_PRESETS}
        isPresetActive={isPresetActive}
        onSelectPreset={onSelectPreset}
        activeCount={activeExtraFilterCount}
        activeChips={[
          ...(role === "super_admin" && filter.outlet
            ? [
                {
                  key: "outlet",
                  label: "Outlet",
                  value:
                    outlets.find((o) => o.id === filter.outlet)?.name ??
                    "Terpilih",
                  onRemove: () => onApplyPatch({ outlet: "" }),
                },
              ]
            : []),
          ...(filter.pkg
            ? [
                {
                  key: "pkg",
                  label: "Paket",
                  value:
                    packages.find((p) => p.id === filter.pkg)?.name ??
                    "Terpilih",
                  onRemove: () => onApplyPatch({ pkg: "" }),
                },
              ]
            : []),
        ] satisfies ActiveFilterChip[]}
        hasDraftChanges={hasDraftChanges}
        showReset={showReset}
        loading={filterPending}
        applyDisabled={isDateRangeInvalid(draftFilter.from, draftFilter.to)}
        onApply={onApplyFilter}
        onReset={onResetFilter}
        extraHeaderBadge={
          filter.rangeWasReversed ? (
            <span className="badge">Rentang tanggal disesuaikan</span>
          ) : undefined
        }
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <DateRangePicker
            from={draftFilter.from}
            to={draftFilter.to}
            onFromChange={(val) => onDraftChange("from", val)}
            onToChange={(val) => onDraftChange("to", val)}
          />
          {role === "super_admin" && (
            <div className="min-w-0">
              <label className="label mb-1 block" htmlFor={outletFilterId}>
                Outlet
              </label>
              <select
                id={outletFilterId}
                className="input"
                value={draftFilter.outlet}
                onChange={(e) => onDraftChange("outlet", e.target.value)}
              >
                <option value="">Semua outlet</option>
                {outlets.map((outlet) => (
                  <option key={outlet.id} value={outlet.id}>
                    {outlet.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="min-w-0">
            <label className="label mb-1 block" htmlFor={packageFilterId}>
              Paket Bundling
            </label>
            <select
              id={packageFilterId}
              className="input"
              value={draftFilter.pkg}
              onChange={(e) => onDraftChange("pkg", e.target.value)}
            >
              <option value="">Semua paket</option>
              {packages.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({formatIDR(Number(item.discount_amount))})
                </option>
              ))}
            </select>
          </div>
        </div>
      </FilterBar>

      {loadError && (
        <ErrorState
          title="Laporan promo bundling gagal dimuat"
          message={loadError}
          onRetry={onReload}
          retryText="Muat ulang"
        />
      )}

      {!loadError && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <ReportKpiCard
              label="Total Paket Terjual"
              value={summary.totalQty.toLocaleString("id-ID")}
              subtext={`${filter.from} s/d ${filter.to}`}
              active={activeSubTab === "packages"}
              onClick={() => setActiveSubTab("packages")}
            />
            <ReportKpiCard
              label="Total Potongan"
              value={formatIDR(Number(summary.totalDiscount || 0))}
              subtext="akumulasi diskon bundling"
              valueClassName="text-red-700 dark:text-red-400"
              active={activeSubTab === "packages"}
              onClick={() => setActiveSubTab("packages")}
            />
            <ReportKpiCard
              label="Jumlah Pencatatan"
              value={summary.totalEntries.toLocaleString("id-ID")}
              subtext="kali input transaksi"
              active={activeSubTab === "cashiers"}
              onClick={() => setActiveSubTab("cashiers")}
            />
            <ReportKpiCard
              label="Kasir & Outlet Aktif"
              value={`${summary.activeCashiersCount} / ${summary.activeOutletsCount}`}
              subtext="kasir · outlet mencatat promo"
              valueClassName="text-emerald-700 dark:text-emerald-400"
              active={activeSubTab === "outlets"}
              onClick={() => setActiveSubTab("outlets")}
            />
          </div>

          <section className="card overflow-hidden">
            <ReportSubTabBar
              baseId={baseId}
              activeTab={activeSubTab}
              counts={{
                cashiers: byCashier.length,
                outlets: byOutlet.length,
                packages: byPackage.length,
              }}
              onChange={setActiveSubTab}
            />

            <div
              id={`${baseId}-panel-${activeSubTab}`}
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-${activeSubTab}`}
              className="p-3 sm:p-4"
            >
              {activeSubTab === "cashiers" && (
                <CashierLeaderboardPanel
                  role={role}
                  rows={byCashier}
                  onGoToInput={onGoToInput}
                />
              )}
              {activeSubTab === "outlets" && (
                <OutletReportPanel rows={byOutlet} />
              )}
              {activeSubTab === "packages" && (
                <PackageReportPanel
                  rows={byPackage}
                  totalQty={summary.totalQty}
                />
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
