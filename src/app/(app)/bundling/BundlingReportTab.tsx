"use client";

import { useId, useState } from "react";
import {
  AlertTriangle,
  Gift,
  Percent,
  Store,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import {
  MobileDateSummary,
  MobileFilterToggle,
} from "@/components/ui/MobileFilterToggle";
import { isoToWIBDisplay } from "@/lib/date";
import { cn, formatIDR } from "@/lib/utils";
import {
  hasActiveBundlingFilter,
  type BundlingDatePreset,
  type BundlingFilter,
  type BundlingPackage,
  type BundlingReportData,
} from "./bundlingData";

type Option = { id: string; name: string };

function PresetButton({
  active = false,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn(
        "btn-outline px-2.5 py-1.5 text-xs whitespace-nowrap transition-colors",
        active &&
          "border-red-700 bg-red-700 text-white hover:bg-red-800 dark:border-red-500 dark:bg-red-600 dark:text-white dark:hover:bg-red-700",
      )}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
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
  onResetFilter: () => void;
  onSelectPreset: (preset: BundlingDatePreset) => void;
  isPresetActive: (preset: BundlingDatePreset) => boolean;
  onReload: () => void;
  onGoToInput: () => void;
}) {
  const outletFilterId = useId();
  const packageFilterId = useId();
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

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
      <div className="card p-3 sm:p-4 space-y-2.5 sm:space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <MobileFilterToggle
            open={mobileFilterOpen}
            onToggle={() => setMobileFilterOpen((o) => !o)}
            activeCount={activeExtraFilterCount}
            desktopTitle="Filter Laporan Bundling"
            loading={filterPending}
          />
          <div
            className={cn(
              "flex flex-wrap items-center gap-2",
              !mobileFilterOpen && !hasDraftChanges && "hidden sm:flex",
            )}
          >
            {showReset && (
              <button
                type="button"
                className="btn-ghost h-9 px-3 text-xs sm:text-sm"
                onClick={onResetFilter}
              >
                <X size={14} />
                Reset
              </button>
            )}
            <button
              type="button"
              className="btn-primary h-9 px-3 text-xs sm:text-sm"
              onClick={() => {
                onApplyFilter();
                setMobileFilterOpen(false);
              }}
              disabled={!hasDraftChanges || filterPending}
            >
              Terapkan Filter
            </button>
          </div>
        </div>

        <MobileDateSummary
          open={mobileFilterOpen}
          from={filter.from}
          to={filter.to}
        />

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          <PresetButton
            active={isPresetActive("today")}
            onClick={() => onSelectPreset("today")}
          >
            Hari ini
          </PresetButton>
          <PresetButton
            active={isPresetActive("7d")}
            onClick={() => onSelectPreset("7d")}
          >
            7H
          </PresetButton>
          <PresetButton
            active={isPresetActive("30d")}
            onClick={() => onSelectPreset("30d")}
          >
            30H
          </PresetButton>
          <PresetButton
            active={isPresetActive("month")}
            onClick={() => onSelectPreset("month")}
          >
            Bulan ini
          </PresetButton>
          <PresetButton
            active={isPresetActive("lastMonth")}
            onClick={() => onSelectPreset("lastMonth")}
          >
            Bulan lalu
          </PresetButton>
        </div>

        <div
          className={cn(
            "grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4",
            mobileFilterOpen ? "grid" : "hidden sm:grid",
          )}
        >
          <DateRangePicker
            from={draftFilter.from}
            to={draftFilter.to}
            onFromChange={(val) => onDraftChange("from", val)}
            onToChange={(val) => onDraftChange("to", val)}
          />
          {role === "super_admin" && (
            <div>
              <label className="label" htmlFor={outletFilterId}>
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
          <div>
            <label className="label" htmlFor={packageFilterId}>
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
      </div>

      {filter.rangeWasReversed && (
        <div className="card p-3 flex items-center gap-2 text-sm">
          <AlertTriangle size={16} className="text-amber-600 shrink-0" />
          <span>
            Tanggal &quot;Dari&quot; lebih besar dari &quot;Sampai&quot;;
            sistem otomatis menukar urutan untuk query.
          </span>
        </div>
      )}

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
            <div className="card p-3 sm:p-4">
              <div
                className="text-xs font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Total Paket Terjual
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums">
                {summary.totalQty.toLocaleString("id-ID")}
              </div>
              <div className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                {filter.from} s/d {filter.to}
              </div>
            </div>

            <div className="card p-3 sm:p-4">
              <div
                className="text-xs font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Total Potongan Diberikan
              </div>
              <div className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-red-700 dark:text-red-400">
                {formatIDR(Number(summary.totalDiscount || 0))}
              </div>
              <div className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                akumulasi diskon bundling
              </div>
            </div>

            <div className="card p-3 sm:p-4">
              <div
                className="text-xs font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Jumlah Pencatatan
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums">
                {summary.totalEntries.toLocaleString("id-ID")}
              </div>
              <div className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                kali input transaksi
              </div>
            </div>

            <div className="card p-3 sm:p-4">
              <div
                className="text-xs font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Kasir &amp; Outlet Aktif
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {summary.activeCashiersCount} / {summary.activeOutletsCount}
              </div>
              <div className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                kasir · outlet mencatat promo
              </div>
            </div>
          </div>

          {/* Laporan per Kasir */}
          <div className="card p-3 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Trophy size={17} className="text-amber-500" />
                  Penjualan &amp; Potongan per Kasir
                </h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  Jumlah paket bundling terjual dan total potongan yang
                  diberikan tiap kasir pada periode terpilih.
                </p>
              </div>
              <button
                type="button"
                className="btn-outline h-8 px-2.5 text-xs"
                onClick={onGoToInput}
              >
                <Gift size={13} />
                Catat Penjualan
              </button>
            </div>

            {byCashier.length === 0 ? (
              <EmptyState
                title="Belum ada penjualan bundling di periode ini"
                description="Mulai catat penjualan bundling di tab Input & Riwayat atau ubah rentang filter."
                action={
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={onGoToInput}
                  >
                    Catat Penjualan Bundling
                  </button>
                }
              />
            ) : (
              <>
                {/* Mobile cards */}
                <div className="space-y-2.5 sm:hidden">
                  {byCashier.map((row, idx) => (
                    <div
                      key={row.cashierId}
                      className="rounded-lg border p-3 space-y-2"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="badge font-bold">#{idx + 1}</span>
                            <span className="font-bold text-sm truncate">
                              {row.cashierName}
                            </span>
                            {!row.isActive && (
                              <span className="badge">Nonaktif</span>
                            )}
                          </div>
                          <div
                            className="text-xs mt-0.5"
                            style={{ color: "var(--muted)" }}
                          >
                            {row.outletName} · {row.entriesCount}x input
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-bold text-sm tabular-nums">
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
                              className="badge text-[11px]"
                            >
                              {item.packageName}: {item.qty}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Desktop table */}
                <div
                  className="hidden sm:block overflow-auto rounded-md border"
                  style={{ borderColor: "var(--border)" }}
                >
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
                      {byCashier.map((row, idx) => (
                        <tr key={row.cashierId}>
                          <td>
                            <span
                              className={cn(
                                "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold",
                                idx === 0
                                  ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                                  : idx === 1
                                    ? "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100"
                                    : idx === 2
                                      ? "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200"
                                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
                              )}
                            >
                              {idx + 1}
                            </span>
                          </td>
                          <td>
                            <div className="font-semibold">
                              {row.cashierName}
                              {!row.isActive && (
                                <span className="ml-1.5 badge">Nonaktif</span>
                              )}
                            </div>
                            <div
                              className="text-xs"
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
                                  className="badge text-[11px]"
                                >
                                  {item.packageName}: {item.qty}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="text-right text-xs whitespace-nowrap">
                            {row.lastSoldAt
                              ? isoToWIBDisplay(row.lastSoldAt)
                              : "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Laporan per Outlet & Rekap per Paket */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="card p-3 sm:p-4 space-y-3">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Store size={17} />
                  Penjualan &amp; Potongan per Outlet
                </h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  Total paket terjual, potongan diberikan, dan keaktifan kasir
                  di tiap outlet.
                </p>
              </div>

              {byOutlet.length === 0 ? (
                <EmptyState
                  title="Belum ada data outlet"
                  description="Tidak ada outlet pada cakupan filter saat ini."
                />
              ) : (
                <div
                  className="overflow-auto rounded-md border"
                  style={{ borderColor: "var(--border)" }}
                >
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Outlet</th>
                        <th className="text-right">Paket</th>
                        <th className="text-right">Total Potongan</th>
                        <th className="text-right">Kasir</th>
                      </tr>
                    </thead>
                    <tbody>
                      {byOutlet.map((row) => (
                        <tr key={row.outletId}>
                          <td>
                            <div className="font-semibold">
                              {row.outletName}
                            </div>
                            {row.packageBreakdown.length > 0 ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {row.packageBreakdown.map((item) => (
                                  <span
                                    key={item.packageId}
                                    className="badge text-[11px]"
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
                          <td className="text-right font-bold tabular-nums">
                            {row.totalQty.toLocaleString("id-ID")}
                          </td>
                          <td className="text-right font-bold text-red-700 dark:text-red-400 tabular-nums whitespace-nowrap">
                            {formatIDR(Number(row.totalDiscount || 0))}
                          </td>
                          <td className="text-right tabular-nums whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              <Users size={12} />
                              {row.activeCashiersInPeriod}/
                              {row.totalActiveCashiers}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card p-3 sm:p-4 space-y-3">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Percent size={17} />
                  Rekap per Jenis Paket Bundling
                </h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  Paket promo paling diminati beserta akumulasi potongannya.
                </p>
              </div>

              {byPackage.length === 0 ? (
                <EmptyState
                  title="Belum ada paket bundling"
                  description="Tambahkan paket bundling di tab Kelola."
                />
              ) : (
                <div
                  className="overflow-auto rounded-md border"
                  style={{ borderColor: "var(--border)" }}
                >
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
                      {byPackage.map((row) => {
                        const share =
                          summary.totalQty > 0
                            ? Math.round((row.totalQty / summary.totalQty) * 100)
                            : 0;
                        return (
                          <tr key={row.packageId}>
                            <td>
                              <div className="font-semibold">
                                {row.packageName}
                                {!row.isActive && (
                                  <span className="ml-1.5 badge">Nonaktif</span>
                                )}
                              </div>
                              <div
                                className="text-xs"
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
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
