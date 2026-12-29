"use client";

import { useId, useRef, useState } from "react";
import { Building2, Package, Tag } from "lucide-react";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FilterBar, type ActiveFilterChip } from "@/components/ui/FilterBar";
import {
  STANDARD_DATE_PRESETS,
  isDateRangeInvalid,
} from "@/lib/filterPresets";
import { cn, formatIDR } from "@/lib/utils";
import {
  hasActiveStatementFilter,
  type StatementCategory,
  type StatementCategoryReportRow,
  type StatementDatePreset,
  type StatementFilter,
  type StatementOutletOption,
  type StatementOutletReportRow,
  type StatementProductReportRow,
  type StatementReportData,
  type StatementReportSubTab,
} from "./statementData";

const SUB_TAB_ORDER: readonly StatementReportSubTab[] = [
  "category",
  "outlet",
  "product",
];

function ReportSubTabBar({
  baseId,
  activeTab,
  counts,
  onChange,
}: {
  baseId: string;
  activeTab: StatementReportSubTab;
  counts: Record<StatementReportSubTab, number>;
  onChange: (next: StatementReportSubTab) => void;
}) {
  const tabRefs = useRef<
    Partial<Record<StatementReportSubTab, HTMLButtonElement | null>>
  >({});

  const items: Array<{
    key: StatementReportSubTab;
    label: string;
    icon: typeof Tag;
  }> = [
    { key: "category", label: "Per Kategori", icon: Tag },
    { key: "outlet", label: "Per Outlet", icon: Building2 },
    { key: "product", label: "Produk Terdampak", icon: Package },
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
      aria-label="Bagian Rekap Laporan Berita Acara"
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

function CategoryReportPanel({
  rows,
  isAdmin,
}: {
  rows: StatementCategoryReportRow[];
  isAdmin: boolean;
}) {
  if (!rows.length) {
    return (
      <EmptyState
        embedded
        icon={Tag}
        title="Belum ada rekap kategori"
        description="Tidak ada data kategori berita acara pada periode terpilih."
      />
    );
  }
  return (
    <div className="space-y-3">
      <h2 className="text-base font-bold text-slate-950 dark:text-white">
        Rekap per Kategori
      </h2>
      <div className="space-y-2 sm:hidden">
        {rows.map((row) => (
          <div
            key={row.categoryId ?? row.categoryName}
            className="rounded-xl bg-slate-50/90 p-3 space-y-1.5 dark:bg-slate-800/45"
          >
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-950 dark:text-white">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: row.categoryColor }}
                aria-hidden
              />
              <span>{row.categoryName}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div>
                <span style={{ color: "var(--muted)" }}>Surat: </span>
                <strong>{row.statementsCount.toLocaleString("id-ID")}</strong>
              </div>
              <div>
                <span style={{ color: "var(--muted)" }}>Qty: </span>
                <strong>{row.totalQty.toLocaleString("id-ID")}</strong>
              </div>
              {isAdmin && (
                <div className="col-span-2">
                  <span style={{ color: "var(--muted)" }}>Estimasi HPP: </span>
                  <strong>{formatIDR(Number(row.totalEstimatedHpp))}</strong>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="hidden overflow-x-auto sm:block">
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
            {rows.map((row) => (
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
  );
}

function OutletReportPanel({
  rows,
  isAdmin,
}: {
  rows: StatementOutletReportRow[];
  isAdmin: boolean;
}) {
  if (!rows.length) {
    return (
      <EmptyState
        embedded
        icon={Building2}
        title="Belum ada rekap outlet"
        description="Tidak ada data outlet pada periode terpilih."
      />
    );
  }
  return (
    <div className="space-y-3">
      <h2 className="text-base font-bold text-slate-950 dark:text-white">
        Rekap per Outlet
      </h2>
      <div className="space-y-2 sm:hidden">
        {rows.map((row) => (
          <div
            key={row.outletId}
            className="rounded-xl bg-slate-50/90 p-3 space-y-1.5 dark:bg-slate-800/45"
          >
            <div className="font-semibold text-sm text-slate-950 dark:text-white">
              {row.outletName}
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-xs tabular-nums">
              <div>
                <span style={{ color: "var(--muted)" }}>Surat: </span>
                <strong>{row.statementsCount.toLocaleString("id-ID")}</strong>
              </div>
              <div>
                <span style={{ color: "var(--muted)" }}>Qty: </span>
                <strong>{row.totalQty.toLocaleString("id-ID")}</strong>
              </div>
              <div>
                <span style={{ color: "var(--muted)" }}>Menunggu: </span>
                <strong>{row.pendingCount.toLocaleString("id-ID")}</strong>
              </div>
              <div>
                <span style={{ color: "var(--muted)" }}>Disetujui: </span>
                <strong>{row.approvedCount.toLocaleString("id-ID")}</strong>
              </div>
              {isAdmin && (
                <div className="col-span-2">
                  <span style={{ color: "var(--muted)" }}>Estimasi HPP: </span>
                  <strong>{formatIDR(Number(row.totalEstimatedHpp))}</strong>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="hidden overflow-x-auto sm:block">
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
            {rows.map((row) => (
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
  );
}

function ProductReportPanel({
  rows,
  isAdmin,
}: {
  rows: StatementProductReportRow[];
  isAdmin: boolean;
}) {
  if (!rows.length) {
    return (
      <EmptyState
        embedded
        icon={Package}
        title="Belum ada produk terdampak"
        description="Tidak ada produk pada berita acara di periode terpilih."
      />
    );
  }
  return (
    <div className="space-y-3">
      <h2 className="text-base font-bold text-slate-950 dark:text-white">
        Produk Terdampak
      </h2>
      <div className="space-y-2 sm:hidden">
        {rows.map((row) => (
          <div
            key={row.productName}
            className="rounded-xl bg-slate-50/90 p-3 flex items-center justify-between gap-2 text-xs dark:bg-slate-800/45"
          >
            <div className="min-w-0">
              <div className="font-semibold text-sm truncate text-slate-950 dark:text-white">
                {row.productName}
              </div>
              <div className="tabular-nums" style={{ color: "var(--muted)" }}>
                {row.statementsCount.toLocaleString("id-ID")} surat
              </div>
            </div>
            <div className="text-right shrink-0 tabular-nums">
              <div className="text-sm font-bold text-slate-950 dark:text-white">
                {row.totalQty.toLocaleString("id-ID")} pcs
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
      <div className="hidden overflow-x-auto sm:block">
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
            {rows.map((row) => (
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
  onApplyPatch,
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
  onApplyPatch: (patch: Partial<StatementFilter>) => void;
  onResetFilter: () => void;
  onSelectPreset: (preset: StatementDatePreset) => void;
  isPresetActive: (preset: StatementDatePreset) => boolean;
  onReload: () => void;
}) {
  const baseId = useId();
  const [activeSubTab, setActiveSubTab] =
    useState<StatementReportSubTab>("category");
  const isAdmin = role === "super_admin";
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
      <FilterBar
        title="Filter Laporan"
        from={filter.from}
        to={filter.to}
        presets={STANDARD_DATE_PRESETS}
        isPresetActive={isPresetActive}
        onSelectPreset={onSelectPreset}
        activeCount={activeExtraFilterCount}
        activeChips={[
          ...(isAdmin && filter.outlet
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
          ...(filter.category
            ? [
                {
                  key: "category",
                  label: "Kategori",
                  value:
                    categories.find((c) => c.id === filter.category)?.name ??
                    "Terpilih",
                  onRemove: () => onApplyPatch({ category: "" }),
                },
              ]
            : []),
          ...(filter.status
            ? [
                {
                  key: "status",
                  label: "Status",
                  value:
                    filter.status === "pending_spv"
                      ? "Menunggu SPV"
                      : filter.status === "approved"
                        ? "Disetujui SPV"
                        : "Ditolak SPV",
                  onRemove: () => onApplyPatch({ status: "" }),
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
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <DateRangePicker
            from={draftFilter.from}
            to={draftFilter.to}
            onFromChange={(val) => onDraftChange("from", val)}
            onToChange={(val) => onDraftChange("to", val)}
          />
          {isAdmin && (
            <div className="min-w-0">
              <label className="label mb-1 block" htmlFor={`${baseId}-outlet`}>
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
          <div className="min-w-0">
            <label className="label mb-1 block" htmlFor={`${baseId}-category`}>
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
          <div className="min-w-0">
            <label className="label mb-1 block" htmlFor={`${baseId}-status`}>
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
      </FilterBar>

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
            <section className="card overflow-hidden">
              <ReportSubTabBar
                baseId={baseId}
                activeTab={activeSubTab}
                counts={{
                  category: byCategory.length,
                  outlet: byOutlet.length,
                  product: byProduct.length,
                }}
                onChange={setActiveSubTab}
              />
              <div
                id={`${baseId}-panel-${activeSubTab}`}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-${activeSubTab}`}
                className="p-3 sm:p-4"
              >
                {activeSubTab === "category" && (
                  <CategoryReportPanel rows={byCategory} isAdmin={isAdmin} />
                )}
                {activeSubTab === "outlet" && (
                  <OutletReportPanel rows={byOutlet} isAdmin={isAdmin} />
                )}
                {activeSubTab === "product" && (
                  <ProductReportPanel rows={byProduct} isAdmin={isAdmin} />
                )}
              </div>
            </section>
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
