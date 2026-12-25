"use client";

import { useId, useState } from "react";
import { X } from "lucide-react";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import {
  MobileDateSummary,
  MobileFilterToggle,
} from "@/components/ui/MobileFilterToggle";
import { cn, formatIDR } from "@/lib/utils";
import {
  hasActiveStatementFilter,
  type StatementCategory,
  type StatementDatePreset,
  type StatementFilter,
  type StatementOutletOption,
  type StatementReportData,
} from "./statementData";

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

export function StatementReportTab({
  role,
  outlets,
  categories,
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
}: {
  role: "super_admin" | "kasir";
  outlets: StatementOutletOption[];
  categories: StatementCategory[];
  report: StatementReportData;
  loadError: string | null;
  filter: StatementFilter;
  draftFilter: StatementFilter;
  filterPending: boolean;
  onDraftChange: (
    key: "from" | "to" | "outlet" | "category" | "status",
    value: string,
  ) => void;
  onApplyFilter: () => void;
  onResetFilter: () => void;
  onSelectPreset: (preset: StatementDatePreset) => void;
  isPresetActive: (preset: StatementDatePreset) => boolean;
  onReload: () => void;
}) {
  const baseId = useId();
  const isAdmin = role === "super_admin";
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet ||
    draftFilter.category !== filter.category ||
    draftFilter.status !== filter.status;
  const showReset = hasActiveStatementFilter(filter) || hasDraftChanges;
  const activeExtraFilterCount = [
    Boolean(filter.outlet),
    Boolean(filter.category),
    Boolean(filter.status),
  ].filter(Boolean).length;

  const { summary, byCategory, byOutlet, byProduct } = report;

  return (
    <div className="space-y-4">
      <div className="card p-3 sm:p-4 space-y-2.5 sm:space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <MobileFilterToggle
            open={mobileFilterOpen}
            onToggle={() => setMobileFilterOpen((o) => !o)}
            activeCount={activeExtraFilterCount}
            desktopTitle="Filter Laporan"
            loading={filterPending}
          />
          <div
            className={cn(
              "flex flex-wrap gap-2",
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
          {isAdmin && (
            <div>
              <label className="label" htmlFor={`${baseId}-outlet`}>
                Outlet
              </label>
              <select
                id={`${baseId}-outlet`}
                className="input"
                value={draftFilter.outlet}
                onChange={(e) => onDraftChange("outlet", e.target.value)}
              >
                <option value="">Semua outlet</option>
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="label" htmlFor={`${baseId}-category`}>
              Kategori
            </label>
            <select
              id={`${baseId}-category`}
              className="input"
              value={draftFilter.category}
              onChange={(e) => onDraftChange("category", e.target.value)}
            >
              <option value="">Semua kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor={`${baseId}-status`}>
              Status
            </label>
            <select
              id={`${baseId}-status`}
              className="input"
              value={draftFilter.status}
              onChange={(e) => onDraftChange("status", e.target.value)}
            >
              <option value="">Semua status</option>
              <option value="pending_spv">Menunggu SPV</option>
              <option value="approved">Disetujui SPV</option>
              <option value="rejected">Ditolak SPV</option>
            </select>
          </div>
        </div>
      </div>

      {loadError && (
        <ErrorState
          title="Laporan berita acara gagal dimuat"
          message={loadError}
          onRetry={onReload}
          retryText="Muat ulang"
        />
      )}

      {!loadError && (
        <>
          <div
            className={cn(
              "grid grid-cols-2 gap-2.5",
              isAdmin ? "lg:grid-cols-5" : "lg:grid-cols-4",
            )}
          >
            <KpiCard
              title="Total Surat"
              value={summary.totalStatements.toLocaleString("id-ID")}
              tone="slate"
            />
            <KpiCard
              title="Menunggu SPV"
              value={summary.pendingCount.toLocaleString("id-ID")}
              tone="amber"
            />
            <KpiCard
              title="Disetujui"
              value={summary.approvedCount.toLocaleString("id-ID")}
              tone="emerald"
            />
            <KpiCard
              title="Total Qty Produk"
              value={summary.totalQty.toLocaleString("id-ID")}
              tone="sky"
            />
            {isAdmin && (
              <KpiCard
                title="Estimasi HPP"
                value={formatIDR(Number(summary.totalEstimatedHpp))}
                tone="red"
                className="col-span-2 lg:col-span-1"
              />
            )}
          </div>

          {summary.totalStatements === 0 ? (
            <EmptyState
              title="Belum ada data berita acara di periode ini"
              description="Ubah rentang tanggal atau buat surat pernyataan baru."
            />
          ) : (
            <div className="space-y-4">
              {/* Per Kategori */}
              <div className="card p-3 sm:p-4 space-y-3">
                <h2 className="text-base font-bold">Rekap per Kategori</h2>
                <div className="space-y-2 sm:hidden">
                  {byCategory.map((row) => (
                    <div
                      key={row.categoryId ?? row.categoryName}
                      className="rounded-lg border p-3 space-y-1.5"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <div className="flex items-center gap-2 font-semibold text-sm">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: row.categoryColor }}
                          aria-hidden
                        />
                        <span>{row.categoryName}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span style={{ color: "var(--muted)" }}>Surat: </span>
                          <strong>{row.statementsCount}</strong>
                        </div>
                        <div>
                          <span style={{ color: "var(--muted)" }}>Qty: </span>
                          <strong>{row.totalQty}</strong>
                        </div>
                        {isAdmin && (
                          <div className="col-span-2">
                            <span style={{ color: "var(--muted)" }}>
                              Estimasi HPP:{" "}
                            </span>
                            <strong>{formatIDR(Number(row.totalEstimatedHpp))}</strong>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-auto sm:block">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Kategori</th>
                        <th className="text-right">Jumlah Surat</th>
                        <th className="text-right">Total Qty</th>
                        {isAdmin && <th className="text-right">Estimasi HPP</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {byCategory.map((row) => (
                        <tr key={row.categoryId ?? row.categoryName}>
                          <td>
                            <div className="flex items-center gap-2 font-medium">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: row.categoryColor }}
                                aria-hidden
                              />
                              <span>{row.categoryName}</span>
                            </div>
                          </td>
                          <td className="text-right tabular-nums">
                            {row.statementsCount.toLocaleString("id-ID")}
                          </td>
                          <td className="text-right tabular-nums font-semibold">
                            {row.totalQty.toLocaleString("id-ID")}
                          </td>
                          {isAdmin && (
                            <td className="text-right tabular-nums">
                              {formatIDR(Number(row.totalEstimatedHpp))}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Per Outlet */}
              <div className="card p-3 sm:p-4 space-y-3">
                <h2 className="text-base font-bold">Rekap per Outlet</h2>
                <div className="space-y-2 sm:hidden">
                  {byOutlet.map((row) => (
                    <div
                      key={row.outletId}
                      className="rounded-lg border p-3 space-y-1.5"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <div className="font-semibold text-sm">{row.outletName}</div>
                      <div className="grid grid-cols-2 gap-1.5 text-xs">
                        <div>
                          <span style={{ color: "var(--muted)" }}>Surat: </span>
                          <strong>{row.statementsCount}</strong>
                        </div>
                        <div>
                          <span style={{ color: "var(--muted)" }}>Qty: </span>
                          <strong>{row.totalQty}</strong>
                        </div>
                        <div>
                          <span style={{ color: "var(--muted)" }}>Menunggu: </span>
                          <strong>{row.pendingCount}</strong>
                        </div>
                        <div>
                          <span style={{ color: "var(--muted)" }}>Disetujui: </span>
                          <strong>{row.approvedCount}</strong>
                        </div>
                        {isAdmin && (
                          <div className="col-span-2">
                            <span style={{ color: "var(--muted)" }}>
                              Estimasi HPP:{" "}
                            </span>
                            <strong>{formatIDR(Number(row.totalEstimatedHpp))}</strong>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-auto sm:block">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Outlet</th>
                        <th className="text-right">Surat</th>
                        <th className="text-right">Menunggu</th>
                        <th className="text-right">Disetujui</th>
                        <th className="text-right">Ditolak</th>
                        <th className="text-right">Total Qty</th>
                        {isAdmin && <th className="text-right">Estimasi HPP</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {byOutlet.map((row) => (
                        <tr key={row.outletId}>
                          <td className="font-medium">{row.outletName}</td>
                          <td className="text-right tabular-nums">
                            {row.statementsCount.toLocaleString("id-ID")}
                          </td>
                          <td className="text-right tabular-nums">
                            {row.pendingCount.toLocaleString("id-ID")}
                          </td>
                          <td className="text-right tabular-nums">
                            {row.approvedCount.toLocaleString("id-ID")}
                          </td>
                          <td className="text-right tabular-nums">
                            {row.rejectedCount.toLocaleString("id-ID")}
                          </td>
                          <td className="text-right tabular-nums font-semibold">
                            {row.totalQty.toLocaleString("id-ID")}
                          </td>
                          {isAdmin && (
                            <td className="text-right tabular-nums">
                              {formatIDR(Number(row.totalEstimatedHpp))}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Per Produk */}
              <div className="card p-3 sm:p-4 space-y-3">
                <h2 className="text-base font-bold">Produk Terdampak</h2>
                <div className="space-y-2 sm:hidden">
                  {byProduct.map((row) => (
                    <div
                      key={row.productName}
                      className="rounded-lg border p-3 flex items-center justify-between gap-2 text-xs"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-sm truncate">
                          {row.productName}
                        </div>
                        <div style={{ color: "var(--muted)" }}>
                          {row.statementsCount} surat
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold tabular-nums">
                          {row.totalQty} pcs
                        </div>
                        {isAdmin && (
                          <div style={{ color: "var(--muted)" }}>
                            {formatIDR(Number(row.totalEstimatedHpp))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-auto sm:block">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Nama Produk</th>
                        <th className="text-right">Jumlah Surat</th>
                        <th className="text-right">Total Qty</th>
                        {isAdmin && <th className="text-right">Estimasi HPP</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {byProduct.map((row) => (
                        <tr key={row.productName}>
                          <td className="font-medium">{row.productName}</td>
                          <td className="text-right tabular-nums">
                            {row.statementsCount.toLocaleString("id-ID")}
                          </td>
                          <td className="text-right tabular-nums font-semibold">
                            {row.totalQty.toLocaleString("id-ID")}
                          </td>
                          {isAdmin && (
                            <td className="text-right tabular-nums">
                              {formatIDR(Number(row.totalEstimatedHpp))}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function KpiCard({
  title,
  value,
  tone,
  className,
}: {
  title: string;
  value: string;
  tone: "slate" | "amber" | "emerald" | "sky" | "red";
  className?: string;
}) {
  const toneClass = {
    slate: "border-l-slate-500 bg-slate-50/80 dark:bg-slate-900/40",
    amber: "border-l-amber-500 bg-amber-50/80 dark:bg-amber-950/20",
    emerald: "border-l-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/20",
    sky: "border-l-sky-500 bg-sky-50/80 dark:bg-sky-950/20",
    red: "border-l-red-500 bg-red-50/80 dark:bg-red-950/20",
  }[tone];

  return (
    <div className={cn("card border-l-4 px-3 py-2.5", toneClass, className)}>
      <div
        className="text-xs uppercase font-semibold"
        style={{ color: "var(--muted)" }}
      >
        {title}
      </div>
      <div className="mt-1 text-lg sm:text-xl font-bold tabular-nums">
        {value}
      </div>
    </div>
  );
}
