"use client";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { formatIDR } from "@/lib/utils";
import { toast } from "@/components/Toast";
import { MerchantBadge } from "@/components/MerchantBadge";
import { Combobox } from "@/components/ui/Combobox";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  isoToWIBDisplay,
  todayWIBKey,
  daysAgoWIBKey,
} from "@/lib/date";
import { AlertCircle, ArrowRight, Boxes, FileSpreadsheet, Landmark, RefreshCw } from "lucide-react";
import type { TransferSummaryStats } from "@/app/(app)/transfers/transferData";
import type { DashboardInventoryAlertSummary } from "@/app/(app)/inventory/inventoryData";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { BackToTop } from "@/components/ui/BackToTop";
import { EmptyState } from "@/components/ui/EmptyState";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { FilterBar, type ActiveFilterChip } from "@/components/ui/FilterBar";
import {
  EXTENDED_DATE_PRESETS,
  formatDateRangeSummary,
  getDatePresetRange,
  isDatePresetActive,
  isDateRangeInvalid,
  type DatePresetKey,
} from "@/lib/filterPresets";
import {
  clearScopedFilterParams,
  copyPersistentUrlParams,
  queryString,
  setScopedFilterParams,
} from "@/lib/urlParams";
import type {
  ComparisonMetric,
  DashboardData,
  DeclineMetric,
  Merchant,
  Option,
  SummaryRow,
  Variant,
} from "./dashboardData";

type DashboardFilter = {
  from: string;
  to: string;
  outlet: string;
  merchant: string;
  variant: string;
  rangeWasReversed?: boolean;
  compMode: string;
  compFrom: string;
  compTo: string;
};
type DashboardFilterKey =
  | "from"
  | "to"
  | "outlet"
  | "merchant"
  | "variant"
  | "compMode"
  | "compFrom"
  | "compTo";

type DetailRow = SummaryRow;

function ChartTabSkeleton() {
  return (
    <div className="card p-3 space-y-3">
      <Skeleton className="h-5 w-44" />
      <Skeleton className="h-52 sm:h-60 lg:h-64 w-full" />
    </div>
  );
}

const TrendTab = dynamic(
  () => import("./DashboardCharts").then((m) => m.TrendTab),
  { ssr: false, loading: () => <ChartTabSkeleton /> },
);
const ProductsTab = dynamic(
  () => import("./DashboardCharts").then((m) => m.ProductsTab),
  { ssr: false, loading: () => <ChartTabSkeleton /> },
);
const MerchantsTab = dynamic(
  () => import("./DashboardCharts").then((m) => m.MerchantsTab),
  { ssr: false, loading: () => <ChartTabSkeleton /> },
);
const OutletsTab = dynamic(
  () => import("./DashboardCharts").then((m) => m.OutletsTab),
  { ssr: false, loading: () => <ChartTabSkeleton /> },
);
const HoursTab = dynamic(
  () => import("./DashboardCharts").then((m) => m.HoursTab),
  { ssr: false, loading: () => <ChartTabSkeleton /> },
);
const DayOfWeekTab = dynamic(
  () => import("./DashboardCharts").then((m) => m.DayOfWeekTab),
  { ssr: false, loading: () => <ChartTabSkeleton /> },
);

type TransactionPage = {
  rows: DetailRow[];
  nextOffset: number;
  hasMore: boolean;
  error?: string;
};
type DashboardTab =
  | "trend"
  | "products"
  | "merchants"
  | "outlets"
  | "hours"
  | "insights"
  | "details"
  | "hari";
type DatePreset = DatePresetKey;
const TAB_LABELS: Record<DashboardTab, string> = {
  trend: "Tren",
  products: "Produk",
  merchants: "Merchant",
  outlets: "Outlet",
  hours: "Jam",
  insights: "Insight",
  details: "Detail",
  hari: "Hari",
};

export function DashboardClient({
  role,
  outlets,
  merchants,
  variants,
  dashboardData,
  previousRange,
  transferSummary,
  inventoryAlerts,
  filter,
  loadErrors,
}: {
  role: "super_admin" | "kasir";
  outlets: Option[];
  merchants: Merchant[];
  variants: Variant[];
  dashboardData: DashboardData;
  previousRange: { from: string; to: string };
  transferSummary?: TransferSummaryStats | null;
  inventoryAlerts?: DashboardInventoryAlertSummary | null;
  filter: DashboardFilter;
  loadErrors?: string[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isExporting, setIsExporting] = useState(false);
  const [filterPending, startFilterTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<DashboardTab>("trend");
  const [draftFilter, setDraftFilter] = useState<DashboardFilter>({
    from: filter.from,
    to: filter.to,
    outlet: filter.outlet,
    merchant: filter.merchant,
    variant: filter.variant,
    compMode: filter.compMode || "auto",
    compFrom: filter.compFrom || "",
    compTo: filter.compTo || "",
  });

  // Filter hidup di query string agar URL bisa dibagikan dan tidak perlu cookie.

  useEffect(() => {
    setDraftFilter({
      from: filter.from,
      to: filter.to,
      outlet: filter.outlet,
      merchant: filter.merchant,
      variant: filter.variant,
      compMode: filter.compMode || "auto",
      compFrom: filter.compFrom || "",
      compTo: filter.compTo || "",
    });
  }, [
    filter.from,
    filter.to,
    filter.outlet,
    filter.merchant,
    filter.variant,
    filter.compMode,
    filter.compFrom,
    filter.compTo,
  ]);

  function buildFilterParams(nextFilter: DashboardFilter) {
    const next = new URLSearchParams();
    copyPersistentUrlParams(searchParams, next);
    next.set("from", nextFilter.from);
    next.set("to", nextFilter.to);
    if (nextFilter.outlet) next.set("outlet", nextFilter.outlet);
    if (nextFilter.merchant) next.set("merchant", nextFilter.merchant);
    if (nextFilter.variant) next.set("variant", nextFilter.variant);

    if (nextFilter.compMode) next.set("comp_mode", nextFilter.compMode);
    if (nextFilter.compFrom) next.set("comp_from", nextFilter.compFrom);
    if (nextFilter.compTo) next.set("comp_to", nextFilter.compTo);

    setScopedFilterParams("dashboard", next, {
      from: nextFilter.from,
      to: nextFilter.to,
      outlet: nextFilter.outlet,
      merchant: nextFilter.merchant,
      variant: nextFilter.variant,
      comp_mode: nextFilter.compMode,
      comp_from: nextFilter.compFrom,
      comp_to: nextFilter.compTo,
    });
    return next;
  }

  function setDraftParam(key: DashboardFilterKey, value: string) {
    setDraftFilter((current) => ({ ...current, [key]: value }));
  }

  function applyFilter(nextFilter = draftFilter) {
    const next = buildFilterParams(nextFilter);
    startFilterTransition(() => router.push(`/dashboard${queryString(next)}`));
  }

  function setRange(from: string, to: string) {
    const nextFilter = { ...filter, from, to };
    setDraftFilter(nextFilter);
    applyFilter(nextFilter);
  }

  const {
    totals,
    comparison,
    daily,
    leaderboard,
    merchantBreakdown,
    outletBreakdown,
    hourly,
    productDeclines,
    merchantDeclines,
    merchantIncreases = [],
    insights,
    dayOfWeek = [],
  } = dashboardData;
  const hasSummaryRows = totals.transactionCount > 0 || totals.qty > 0;

  async function exportCsv() {
    setIsExporting(true);
    try {
      if (activeTab === "trend") {
        await downloadXlsx(
          [
            "Tanggal",
            "Omset",
            "Potongan",
            "NetProfit",
            "BiayaIklan",
            "ProfitBersih",
          ],
          daily.map((r) => [
            r.date,
            r.gross,
            r.fee,
            r.net,
            r.adCost,
            r.cleanProfit,
          ]),
          `tren_harian_${filter.from}_to_${filter.to}.csv`,
        );
        return;
      }

      if (activeTab === "products") {
        await downloadXlsx(
          ["Produk", "Qty", "Omset", "NetProfit"],
          leaderboard.map((r) => [r.name, r.qty, r.gross, r.net]),
          `produk_terlaris_${filter.from}_to_${filter.to}.csv`,
        );
        return;
      }

      if (activeTab === "merchants") {
        await downloadXlsx(
          ["Merchant", "NetProfit", "BiayaIklan", "ProfitBersih"],
          merchantBreakdown.map((r) => [
            r.name,
            r.net,
            r.adCost,
            r.cleanProfit,
          ]),
          `profit_merchant_${filter.from}_to_${filter.to}.csv`,
        );
        return;
      }

      if (activeTab === "outlets") {
        await downloadXlsx(
          [
            "Outlet",
            "Transaksi",
            "Qty",
            "Omset",
            "NetProfit",
            "BiayaIklan",
            "ProfitBersih",
          ],
          outletBreakdown.map((r) => [
            r.name,
            r.transactionCount,
            r.qty,
            r.gross,
            r.net,
            r.adCost,
            r.cleanProfit,
          ]),
          `top_outlet_${filter.from}_to_${filter.to}.csv`,
        );
        return;
      }

      if (activeTab === "hours") {
        await downloadXlsx(
          ["Jam", "Transaksi", "Qty", "Omset", "NetProfit"],
          hourly.map((r) => [
            r.label,
            r.transactionCount,
            r.qty,
            r.gross,
            r.net,
          ]),
          `jam_ramai_${filter.from}_to_${filter.to}.csv`,
        );
        return;
      }

      if (activeTab === "hari") {
        await downloadXlsx(
          [
            "Hari",
            "Transaksi",
            "Qty",
            "Omset",
            "NetProfit",
            "BiayaIklan",
            "ProfitBersih",
          ],
          dayOfWeek.map((r) => [
            r.label,
            r.transactionCount,
            r.qty,
            r.gross,
            r.net,
            r.adCost,
            r.cleanProfit,
          ]),
          `performa_hari_${filter.from}_to_${filter.to}.csv`,
        );
        return;
      }

      if (activeTab === "insights") {
        await downloadXlsx(
          [
            "Kategori",
            "Nama",
            "SaatIni",
            "PeriodeSebelumnya",
            "Selisih",
            "Perubahan",
          ],
          [
            ...comparison.map((r) => [
              r.label,
              "-",
              r.current,
              r.previous,
              r.delta,
              formatPercent(r.percentChange),
            ]),
            ...productDeclines.map((r) => [
              "Produk Turun",
              r.name,
              r.current,
              r.previous,
              r.delta,
              formatPercent(r.percentChange),
            ]),
            ...merchantIncreases.map((r) => [
              "Merchant Naik",
              r.name,
              r.current,
              r.previous,
              r.delta,
              formatPercent(r.percentChange),
            ]),
            ...merchantDeclines.map((r) => [
              "Merchant Turun",
              r.name,
              r.current,
              r.previous,
              r.delta,
              formatPercent(r.percentChange),
            ]),
          ],
          `insight_${filter.from}_to_${filter.to}.csv`,
        );
        return;
      }

      const params = new URLSearchParams({
        from: filter.from,
        to: filter.to,
        format: "flat",
        is_fake: "normal",
      });
      if (filter.outlet) params.set("outlet", filter.outlet);
      if (filter.merchant) params.set("merchant", filter.merchant);
      if (filter.variant) params.set("variant", filter.variant);

      const response = await fetch(
        `/api/transactions/export?${params.toString()}`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        let message = "Gagal export detail transaksi";
        try {
          const payload = await response.json();
          if (payload?.error) message = payload.error;
        } catch {
          // abaikan jika body bukan JSON
        }
        throw new Error(message);
      }
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition");
      const match = disposition?.match(/filename="?([^";]+)"?/);
      const filename =
        match?.[1] ?? `detail_transaksi_${filter.from}_to_${filter.to}.xlsx`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "Gagal export detail transaksi",
        "error",
      );
    } finally {
      setIsExporting(false);
    }
  }

  function isPresetActive(preset: DatePreset) {
    return isDatePresetActive(filter, preset);
  }

  function setRangePreset(preset: DatePreset) {
    const range = getDatePresetRange(preset);
    return setRange(range.from, range.to);
  }

  function clearFilter() {
    const next = new URLSearchParams();
    copyPersistentUrlParams(searchParams, next);
    clearScopedFilterParams("dashboard", next);
    setDraftFilter({
      from: daysAgoWIBKey(6),
      to: todayWIBKey(),
      outlet: "",
      merchant: "",
      variant: "",
      compMode: "auto",
      compFrom: "",
      compTo: "",
    });
    startFilterTransition(() => router.push(`/dashboard${queryString(next)}`));
  }

  const hasActiveFilter =
    filter.from !== daysAgoWIBKey(6) ||
    filter.to !== todayWIBKey() ||
    !!filter.outlet ||
    !!filter.merchant ||
    !!filter.variant ||
    (filter.compMode || "auto") !== "auto" ||
    !!filter.compFrom ||
    !!filter.compTo;
  const activeExtraFilterCount = [
    Boolean(filter.outlet),
    Boolean(filter.merchant),
    Boolean(filter.variant),
    (filter.compMode || "auto") !== "auto",
  ].filter(Boolean).length;
  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet ||
    draftFilter.merchant !== filter.merchant ||
    draftFilter.variant !== filter.variant ||
    draftFilter.compMode !== (filter.compMode || "auto") ||
    draftFilter.compFrom !== (filter.compFrom || "") ||
    draftFilter.compTo !== (filter.compTo || "");
  const showResetFilter = hasActiveFilter || hasDraftChanges;
  const outletOptions = useMemo(
    () => outlets.map((o) => ({ value: o.id, label: o.name })),
    [outlets],
  );
  const merchantOptions = useMemo(
    () => merchants.map((m) => ({ value: m.id, label: m.name })),
    [merchants],
  );
  const variantOptions = useMemo(
    () =>
      variants.map((v) => ({
        value: v.id,
        label: v.name,
        hint: v.base_price != null ? formatIDR(v.base_price) : undefined,
      })),
    [variants],
  );
  const activeChips: ActiveFilterChip[] = useMemo(() => {
    const chips: ActiveFilterChip[] = [];
    if (role === "super_admin" && filter.outlet) {
      const label = outlets.find((o) => o.id === filter.outlet)?.name ?? "Terpilih";
      chips.push({
        key: "outlet",
        label: "Outlet",
        value: label,
        onRemove: () => {
          const nextFilter = { ...filter, outlet: "" };
          setDraftFilter(nextFilter);
          applyFilter(nextFilter);
        },
      });
    }
    if (filter.merchant) {
      const label = merchants.find((m) => m.id === filter.merchant)?.name ?? "Terpilih";
      chips.push({
        key: "merchant",
        label: "Merchant",
        value: label,
        onRemove: () => {
          const nextFilter = { ...filter, merchant: "" };
          setDraftFilter(nextFilter);
          applyFilter(nextFilter);
        },
      });
    }
    if (filter.variant) {
      const label = variants.find((v) => v.id === filter.variant)?.name ?? "Terpilih";
      chips.push({
        key: "variant",
        label: "Varian",
        value: label,
        onRemove: () => {
          const nextFilter = { ...filter, variant: "" };
          setDraftFilter(nextFilter);
          applyFilter(nextFilter);
        },
      });
    }
    const compMode = filter.compMode || "auto";
    if (compMode !== "auto") {
      const compValue =
        compMode === "yoy"
          ? "Tahun Lalu (YoY)"
          : compMode === "none"
            ? "Tanpa Pembanding"
            : `Kustom (${formatDateRangeSummary(filter.compFrom || "", filter.compTo || "")})`;
      chips.push({
        key: "compMode",
        label: "Pembanding",
        value: compValue,
        onRemove: () => {
          const nextFilter = {
            ...filter,
            compMode: "auto",
            compFrom: "",
            compTo: "",
          };
          setDraftFilter(nextFilter);
          applyFilter(nextFilter);
        },
      });
    }
    return chips;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, filter, outlets, merchants, variants]);

  const draftDateInvalid =
    isDateRangeInvalid(draftFilter.from, draftFilter.to) ||
    (draftFilter.compMode === "custom" &&
      isDateRangeInvalid(draftFilter.compFrom, draftFilter.compTo));

  function selectTab(tab: DashboardTab) {
    setActiveTab(tab);
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Ringkasan omset, potongan, biaya iklan, dan performa outlet.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <RefreshButton />
          <button
            type="button"
            className="btn-outline h-9 shrink-0 px-3 text-xs sm:text-sm"
            onClick={exportCsv}
            disabled={
              !hasSummaryRows ||
              isExporting ||
              (activeTab === "insights" && (filter.compMode || "auto") === "none")
            }
          >
            <FileSpreadsheet size={15} aria-hidden="true" />
            {isExporting ? "Exporting..." : `Export ${TAB_LABELS[activeTab]}`}
          </button>
        </div>
      </div>

      <FilterBar
        title="Filter Dashboard"
        from={filter.from}
        to={filter.to}
        presets={EXTENDED_DATE_PRESETS}
        isPresetActive={isPresetActive}
        onSelectPreset={setRangePreset}
        activeChips={activeChips}
        activeCount={activeExtraFilterCount}
        hasDraftChanges={hasDraftChanges}
        showReset={showResetFilter}
        loading={filterPending}
        applyDisabled={draftDateInvalid}
        onApply={() => applyFilter()}
        onReset={clearFilter}
        extraHeaderBadge={
          filter.rangeWasReversed ? (
            <span className="badge">Rentang tanggal disesuaikan</span>
          ) : undefined
        }
        advancedSection={{
          label: "Pembanding Periode",
          activeCount: (filter.compMode || "auto") !== "auto" ? 1 : 0,
          defaultOpen: (filter.compMode || "auto") !== "auto",
          children: (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Mode Pembanding" htmlFor="dash-filter-comp-mode">
                <select
                  id="dash-filter-comp-mode"
                  className="input w-full"
                  value={draftFilter.compMode}
                  onChange={(e) => setDraftParam("compMode", e.target.value)}
                >
                  <option value="auto">Periode Sebelumnya (Otomatis)</option>
                  <option value="yoy">Tahun Lalu (YoY)</option>
                  <option value="custom">Periode Kustom</option>
                  <option value="none">Tanpa Pembanding</option>
                </select>
              </Field>

              {draftFilter.compMode === "custom" && (
                <DateRangePicker
                  fromLabel="Bandingkan Dari"
                  toLabel="Bandingkan Sampai"
                  from={draftFilter.compFrom}
                  to={draftFilter.compTo}
                  onFromChange={(val) => setDraftParam("compFrom", val)}
                  onToChange={(val) => setDraftParam("compTo", val)}
                />
              )}
            </div>
          ),
        }}
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <DateRangePicker
            from={draftFilter.from}
            to={draftFilter.to}
            onFromChange={(val) => setDraftParam("from", val)}
            onToChange={(val) => setDraftParam("to", val)}
          />
          {role === "super_admin" && (
            <Field label="Outlet" htmlFor="dash-filter-outlet">
              <Combobox
                id="dash-filter-outlet"
                options={outletOptions}
                value={draftFilter.outlet}
                onChange={(v) => setDraftParam("outlet", v)}
                placeholder="Semua Outlet"
                clearable
              />
            </Field>
          )}
          <Field label="Merchant" htmlFor="dash-filter-merchant">
            <Combobox
              id="dash-filter-merchant"
              options={merchantOptions}
              value={draftFilter.merchant}
              onChange={(v) => setDraftParam("merchant", v)}
              placeholder="Semua Merchant"
              clearable
            />
          </Field>
          <Field label="Varian Produk" htmlFor="dash-filter-variant">
            <Combobox
              id="dash-filter-variant"
              options={variantOptions}
              value={draftFilter.variant}
              onChange={(v) => setDraftParam("variant", v)}
              placeholder="Semua Varian"
              clearable
            />
          </Field>
        </div>
      </FilterBar>

      {loadErrors && loadErrors.length > 0 && (
        <div
          className="card px-3 py-2 text-xs sm:text-sm"
          style={{ borderColor: "#ef4444" }}
        >
          <div className="flex items-start gap-2">
            <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">Sebagian data gagal dimuat.</div>
              <ul
                className="mt-1 list-disc space-y-1 pl-4"
                style={{ color: "var(--muted)" }}
              >
                {loadErrors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              className="btn-ghost h-8 shrink-0 px-2 text-xs"
              onClick={() => router.refresh()}
            >
              <RefreshCw size={14} />
              Reload
            </button>
          </div>
        </div>
      )}

      {!hasSummaryRows && (!loadErrors || loadErrors.length === 0) && (
        <div
          className="card px-3 py-2 flex items-start gap-2 text-xs sm:text-sm"
          style={{ borderColor: "var(--border)" }}
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0 text-sky-600" />
          <span>
            Belum ada transaksi pada rentang dan filter ini. Ubah filter atau
            pilih periode lain untuk melihat grafik.
          </span>
        </div>
      )}

      {filter.variant && (
        <div
          className="card px-3 py-2 flex items-center gap-2 text-xs sm:text-sm"
          style={{ borderColor: "#8b5cf6" }}
        >
          <AlertCircle size={16} className="text-violet-600" />
          <span>
            Filter varian aktif; biaya iklan tidak dikurangkan karena biaya
            iklan dicatat per outlet dan merchant, bukan per varian.
          </span>
        </div>
      )}

      <>
        {dashboardData.fakeOrder && (dashboardData.fakeOrder.expense > 0 || dashboardData.fakeOrder.loss > 0) && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/60 dark:bg-red-950/30">
            <h3 className="font-bold text-red-800 dark:text-red-200 text-base sm:text-lg mb-3">Anggaran Fake Order (Promosi)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <div className="text-xs sm:text-sm text-red-700 dark:text-red-300">Total Pengeluaran Perusahaan</div>
                <div className="text-lg sm:text-xl font-extrabold text-red-900 dark:text-red-100">{formatIDR(dashboardData.fakeOrder.expense)}</div>
              </div>
              <div>
                <div className="text-xs sm:text-sm text-red-700 dark:text-red-300">Total Pendapatan Bersih (Kembali)</div>
                <div className="text-lg sm:text-xl font-extrabold text-red-900 dark:text-red-100">{formatIDR(dashboardData.fakeOrder.net)}</div>
              </div>
              <div>
                <div className="text-xs sm:text-sm font-bold text-red-800 dark:text-red-200">Total Uang Hangus (Biaya Riil)</div>
                <div className="text-lg sm:text-xl font-black text-red-700 dark:text-red-400">{formatIDR(dashboardData.fakeOrder.loss)}</div>
              </div>
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          <KPI
            title="Total Omset"
            value={formatIDR(totals.gross)}
            variant="gross"
          />
          <KPI
            title="Total Potongan Admin"
            value={formatIDR(totals.fee)}
            variant="fee"
          />
          <KPI
            title="Potongan Admin (%)"
            value={formatPercent(totals.feePercent)}
            variant="percent"
          />
          <KPI title="Net Profit" value={formatIDR(totals.net)} variant="net" />
          <KPI
            title="Biaya Iklan"
            value={formatIDR(totals.adCost)}
            variant="ad"
          />
          <KPI
            title="Profit Bersih"
            value={formatIDR(totals.cleanProfit)}
            variant="clean"
          />
          <KPI title="Total Qty" value={totals.qty.toLocaleString("id-ID")} />
          <KPI
            title="Total Transaksi"
            value={totals.transactionCount.toLocaleString("id-ID")}
          />
          <KPI title="Rata-rata Omset" value={formatIDR(totals.avgGross)} />
          <KPI
            title="Rata-rata Qty"
            value={totals.avgQty.toLocaleString("id-ID", {
              maximumFractionDigits: 2,
            })}
          />
          <KPI title="Rata-rata Net" value={formatIDR(totals.avgNet)} />
        </div>

        {transferSummary && (
          <div className="card p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  aria-hidden="true"
                >
                  <Landmark size={16} />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[color:var(--fg)]">
                    Bukti Transfer (POS &amp; WhatsApp)
                  </div>
                  <div className="text-xs" style={{ color: "var(--muted)" }}>
                    Terpisah dari omset merchant online · {transferSummary.totalCount.toLocaleString("id-ID")} transaksi tercatat
                  </div>
                </div>
              </div>
              <Link
                href={(() => {
                  const params = new URLSearchParams();
                  copyPersistentUrlParams(searchParams, params);
                  params.set("from", filter.from);
                  params.set("to", filter.to);
                  if (role === "super_admin" && filter.outlet) {
                    params.set("outlet", filter.outlet);
                  }
                  return `/transfers${queryString(params)}`;
                })()}
                className="btn-outline h-9 shrink-0 px-3 text-xs sm:text-sm"
              >
                Kelola Bukti Transfer
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
                <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                  Masuk Rekening
                </div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-[color:var(--fg)]">
                  {formatIDR(transferSummary.totalTransferAmount)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
                <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                  Belanja POS
                </div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-[color:var(--fg)]">
                  {formatIDR(transferSummary.totalOrderAmount)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
                <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                  Total Ongkir
                </div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-[color:var(--fg)]">
                  {formatIDR(transferSummary.totalShippingFee)}
                </div>
                {transferSummary.actualShippingCount > 0 && (
                  <div className="mt-0.5 text-[11px] font-medium tabular-nums">
                    <span style={{ color: "var(--muted)" }}>
                      Aktual {formatIDR(transferSummary.totalActualShippingFee)}{" "}
                    </span>
                    <span
                      className={
                        transferSummary.shippingDifferenceTotal >= 0
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-red-600 dark:text-red-400"
                      }
                    >
                      ({transferSummary.shippingDifferenceTotal >= 0 ? "+" : "-"}
                      {formatIDR(
                        Math.abs(transferSummary.shippingDifferenceTotal),
                      )}
                      )
                    </span>
                  </div>
                )}
              </div>
              <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45 flex flex-col justify-center gap-1 text-xs tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5" style={{ color: "var(--muted)" }}>
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                    Menunggu Cek
                  </span>
                  <span className="font-bold text-[color:var(--fg)]">
                    {transferSummary.pendingCount.toLocaleString("id-ID")}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5" style={{ color: "var(--muted)" }}>
                    <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
                    Bermasalah
                  </span>
                  <span className="font-bold text-red-600 dark:text-red-400">
                    {transferSummary.issueCount.toLocaleString("id-ID")}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {inventoryAlerts &&
          inventoryAlerts.expiredCount +
            inventoryAlerts.expiringCount +
            inventoryAlerts.lowStockCount +
            inventoryAlerts.pendingTransfersCount >
            0 && (
            <div className="card p-3.5 sm:p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                    <Boxes size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">
                      Alert Stok &amp; Transfer
                    </div>
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Ringkasan real-time kondisi stok inventori outlet.
                    </div>
                  </div>
                </div>
                <Link
                  href="/inventory"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                >
                  Buka Modul Stok
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs tabular-nums">
                <Link
                  href="/inventory/stock?alert=expiring"
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2.5 transition hover:bg-[var(--hover)] dark:bg-slate-800/45"
                >
                  <span
                    className="inline-flex items-center gap-1.5"
                    style={{ color: "var(--muted)" }}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
                    Exp / Segera Exp
                  </span>
                  <span
                    className={
                      inventoryAlerts.expiredCount + inventoryAlerts.expiringCount > 0
                        ? "font-bold text-red-600 dark:text-red-400"
                        : "font-bold text-[color:var(--fg)]"
                    }
                  >
                    {(
                      inventoryAlerts.expiredCount +
                      inventoryAlerts.expiringCount
                    ).toLocaleString("id-ID")}
                  </span>
                </Link>
                <Link
                  href="/inventory/stock?alert=low"
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2.5 transition hover:bg-[var(--hover)] dark:bg-slate-800/45"
                >
                  <span
                    className="inline-flex items-center gap-1.5"
                    style={{ color: "var(--muted)" }}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                    Stok Menipis
                  </span>
                  <span
                    className={
                      inventoryAlerts.lowStockCount > 0
                        ? "font-bold text-amber-700 dark:text-amber-300"
                        : "font-bold text-[color:var(--fg)]"
                    }
                  >
                    {inventoryAlerts.lowStockCount.toLocaleString("id-ID")}
                  </span>
                </Link>
                <Link
                  href="/inventory/transfers"
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2.5 transition hover:bg-[var(--hover)] dark:bg-slate-800/45"
                >
                  <span
                    className="inline-flex items-center gap-1.5"
                    style={{ color: "var(--muted)" }}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500" aria-hidden="true" />
                    Transfer Aktif
                  </span>
                  <span className="font-bold text-[color:var(--fg)]">
                    {inventoryAlerts.pendingTransfersCount.toLocaleString("id-ID")}
                  </span>
                </Link>
              </div>
            </div>
          )}

        <div
          className="flex overflow-x-auto border-b -mb-1"
          style={{ borderColor: "var(--border)" }}
        >
          <TabButton
            active={activeTab === "trend"}
            onClick={() => selectTab("trend")}
          >
            Tren Harian
          </TabButton>
          <TabButton
            active={activeTab === "products"}
            onClick={() => selectTab("products")}
          >
            Produk Terlaris
          </TabButton>
          <TabButton
            active={activeTab === "merchants"}
            onClick={() => selectTab("merchants")}
          >
            Profit Merchant
          </TabButton>
          <TabButton
            active={activeTab === "outlets"}
            onClick={() => selectTab("outlets")}
          >
            Outlet
          </TabButton>
          <TabButton
            active={activeTab === "hours"}
            onClick={() => selectTab("hours")}
          >
            Jam Ramai
          </TabButton>
          <TabButton
            active={activeTab === "insights"}
            onClick={() => selectTab("insights")}
          >
            Insight
          </TabButton>
          <TabButton
            active={activeTab === "hari"}
            onClick={() => selectTab("hari")}
          >
            Hari
          </TabButton>
          <TabButton
            active={activeTab === "details"}
            onClick={() => selectTab("details")}
          >
            Detail Transaksi
          </TabButton>
        </div>

        {activeTab === "trend" && <TrendTab daily={daily} />}
        {activeTab === "products" && <ProductsTab leaderboard={leaderboard} />}
        {activeTab === "merchants" && (
          <MerchantsTab merchantBreakdown={merchantBreakdown} />
        )}
        {activeTab === "outlets" && (
          <OutletsTab outletBreakdown={outletBreakdown} />
        )}
        {activeTab === "hours" && <HoursTab hourly={hourly} />}
        {activeTab === "hari" && <DayOfWeekTab dayOfWeek={dayOfWeek} />}
        {activeTab === "insights" && (
          <InsightsTab
            comparison={comparison}
            previousRange={previousRange}
            productDeclines={productDeclines}
            merchantDeclines={merchantDeclines}
            merchantIncreases={merchantIncreases}
            insights={insights}
            compMode={filter.compMode}
          />
        )}
        {activeTab === "details" && <DetailTransactions filter={filter} />}
      </>
      <BackToTop />
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={`px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium whitespace-nowrap border-b-2 ${active ? "text-red-700 dark:text-red-300" : ""}`}
      style={{
        borderColor: active ? "#b91c1c" : "transparent",
        color: active ? undefined : "var(--muted)",
      }}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={htmlFor}
        className="mb-1 block text-xs font-medium"
        style={{ color: "var(--muted)" }}
      >
        {label}
      </label>
      {children}
    </div>
  );
}

function IncreaseTable({
  title,
  metricLabel,
  rows,
  currency,
}: {
  title: string;
  metricLabel: string;
  rows: DeclineMetric[];
  currency?: boolean;
}) {
  return (
    <div className="card p-3">
      <h3 className="text-sm font-semibold mb-2">
        {title}{" "}
        <span
          className="ml-1 text-xs font-normal"
          style={{ color: "var(--muted)" }}
        >
          ({metricLabel})
        </span>
      </h3>
      <div className="space-y-2 sm:hidden">
        {rows.map((row) => (
          <div
            key={row.name}
            className="rounded-xl bg-slate-50/90 p-3 space-y-1 text-xs dark:bg-slate-800/45"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-sm truncate text-slate-950 dark:text-white">
                {row.name}
              </span>
              <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                +{formatPercent(row.percentChange)}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 tabular-nums" style={{ color: "var(--muted)" }}>
              <span>Saat Ini: {currency ? formatIDR(row.current) : row.current.toLocaleString("id-ID")}</span>
              <span>Sblm: {currency ? formatIDR(row.previous) : row.previous.toLocaleString("id-ID")}</span>
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                +{currency ? formatIDR(row.delta) : row.delta.toLocaleString("id-ID")}
              </span>
            </div>
          </div>
        ))}
        {!rows.length && (
          <EmptyState embedded title="Tidak ada data" description={`Belum ada kenaikan ${metricLabel.toLowerCase()} pada periode ini.`} />
        )}
      </div>
      <div className="hidden sm:block overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Nama</th>
              <th className="text-right">Saat Ini</th>
              <th className="text-right">Sebelumnya</th>
              <th className="text-right">Naik</th>
              <th className="text-right">%</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <td>{row.name}</td>
                <td className="text-right tabular-nums">
                  {currency
                    ? formatIDR(row.current)
                    : row.current.toLocaleString("id-ID")}
                </td>
                <td className="text-right tabular-nums">
                  {currency
                    ? formatIDR(row.previous)
                    : row.previous.toLocaleString("id-ID")}
                </td>
                <td className="text-right tabular-nums text-emerald-600 dark:text-emerald-400 font-medium">
                  +{currency ? formatIDR(row.delta) : row.delta.toLocaleString("id-ID")}
                </td>
                <td className="text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                  +{formatPercent(row.percentChange)}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={5} className="p-3">
                  <EmptyState embedded title="Tidak ada data" description={`Belum ada kenaikan ${metricLabel.toLowerCase()} pada periode ini.`} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const InsightsTab = memo(function InsightsTab({
  comparison,
  previousRange,
  productDeclines,
  merchantDeclines,
  merchantIncreases,
  insights,
  compMode = "auto",
}: {
  comparison: ComparisonMetric[];
  previousRange: { from: string; to: string };
  productDeclines: DeclineMetric[];
  merchantDeclines: DeclineMetric[];
  merchantIncreases: DeclineMetric[];
  insights: string[];
  compMode?: string;
}) {
  if (compMode === "none") {
    return (
      <div className="card p-6 text-center space-y-2 flex flex-col items-center justify-center min-h-[300px]">
        <AlertCircle className="text-slate-400 dark:text-slate-600 mb-1" size={32} />
        <h3 className="text-sm font-semibold">Perbandingan Periode Dinonaktifkan</h3>
        <p className="text-xs max-w-sm" style={{ color: "var(--muted)" }}>
          Aktifkan pembanding periode di bagian filter jika Anda ingin melihat rangkuman performa dan perbandingan periode.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-3 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h3 className="text-sm font-semibold">Perbandingan Periode</h3>
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            vs {previousRange.from} - {previousRange.to}
          </span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {comparison.map((item) => (
            <ComparisonCard key={item.label} item={item} />
          ))}
        </div>
      </div>

      <div className="card p-3">
        <h3 className="text-sm font-semibold mb-2">Insight Otomatis</h3>
        <div className="space-y-2 text-sm">
          {insights.map((item) => (
            <div
              key={item}
              className="rounded-xl border px-3 py-2"
              style={{ borderColor: "var(--border)" }}
            >
              {item}
            </div>
          ))}
          {!insights.length && (
            <div className="py-6 text-center" style={{ color: "var(--muted)" }}>
              Belum ada insight untuk rentang ini.
            </div>
          )}
        </div>
      </div>

      <DeclineTable
        title="Produk yang Performanya Turun"
        metricLabel="Qty"
        rows={productDeclines}
      />
      <IncreaseTable
        title="Merchant yang Performanya Naik"
        metricLabel="Net Profit"
        rows={merchantIncreases}
        currency
      />
      <DeclineTable
        title="Merchant yang Performanya Turun"
        metricLabel="Net Profit"
        rows={merchantDeclines}
        currency
      />
    </div>
  );
});

function ComparisonCard({ item }: { item: ComparisonMetric }) {
  const isUp = item.delta >= 0;
  return (
    <div
      className="rounded-xl border px-3 py-2"
      style={{ borderColor: "var(--border)" }}
    >
      <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>
        {item.label}
      </div>
      <div className="mt-1 text-lg font-bold">
        {formatMetricValue(item.current, item.format)}
      </div>
      <div
        className={`text-xs font-medium ${isUp ? "text-emerald-600 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}
      >
        {isUp ? "+" : ""}
        {formatMetricValue(item.delta, item.format)} ({isUp ? "+" : ""}
        {formatPercent(item.percentChange)})
      </div>
      <div className="text-xs" style={{ color: "var(--muted)" }}>
        Sebelumnya {formatMetricValue(item.previous, item.format)}
      </div>
    </div>
  );
}

function DeclineTable({
  title,
  metricLabel,
  rows,
  currency,
}: {
  title: string;
  metricLabel: string;
  rows: DeclineMetric[];
  currency?: boolean;
}) {
  return (
    <div className="card p-3">
      <h3 className="text-sm font-semibold mb-2">
        {title}{" "}
        <span
          className="ml-1 text-xs font-normal"
          style={{ color: "var(--muted)" }}
        >
          ({metricLabel})
        </span>
      </h3>
      <div className="space-y-2 sm:hidden">
        {rows.map((row) => (
          <div
            key={row.name}
            className="rounded-xl bg-slate-50/90 p-3 space-y-1 text-xs dark:bg-slate-800/45"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-sm truncate text-slate-950 dark:text-white">
                {row.name}
              </span>
              <span className="font-bold tabular-nums text-red-700 dark:text-red-300 shrink-0">
                {formatPercent(row.percentChange)}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 tabular-nums" style={{ color: "var(--muted)" }}>
              <span>Saat Ini: {currency ? formatIDR(row.current) : row.current.toLocaleString("id-ID")}</span>
              <span>Sblm: {currency ? formatIDR(row.previous) : row.previous.toLocaleString("id-ID")}</span>
              <span className="font-medium text-red-700 dark:text-red-300">
                -{currency ? formatIDR(Math.abs(row.delta)) : Math.abs(row.delta).toLocaleString("id-ID")}
              </span>
            </div>
          </div>
        ))}
        {!rows.length && (
          <EmptyState
            embedded
            title="Tidak ada penurunan"
            description={`Tidak ada penurunan ${metricLabel.toLowerCase()} yang terdeteksi.`}
          />
        )}
      </div>
      <div className="hidden sm:block overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Nama</th>
              <th className="text-right">Saat Ini</th>
              <th className="text-right">Sebelumnya</th>
              <th className="text-right">Turun</th>
              <th className="text-right">%</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <td>{row.name}</td>
                <td className="text-right tabular-nums">
                  {currency
                    ? formatIDR(row.current)
                    : row.current.toLocaleString("id-ID")}
                </td>
                <td className="text-right tabular-nums">
                  {currency
                    ? formatIDR(row.previous)
                    : row.previous.toLocaleString("id-ID")}
                </td>
                <td className="text-right tabular-nums">
                  {currency
                    ? formatIDR(Math.abs(row.delta))
                    : Math.abs(row.delta).toLocaleString("id-ID")}
                </td>
                <td className="text-right tabular-nums text-red-700 dark:text-red-300">
                  {formatPercent(row.percentChange)}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={5} className="p-3">
                  <EmptyState
                    embedded
                    title="Tidak ada penurunan"
                    description={`Tidak ada penurunan ${metricLabel.toLowerCase()} yang terdeteksi.`}
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function getGross(row: SummaryRow) {
  return row.qty * row.initial_price;
}

function formatPercent(value: number) {
  return `${value.toLocaleString("id-ID", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
}

function formatMetricValue(value: number, format: "currency" | "number") {
  if (format === "currency") return formatIDR(value);
  return value.toLocaleString("id-ID", {
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  });
}

async function downloadXlsx(
  headers: string[],
  data: Array<Array<string | number>>,
  filename: string,
) {
  const response = await fetch("/api/dashboard/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ headers, rows: data, filename }),
  });
  if (!response.ok) throw new Error("Gagal export dashboard");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.replace(/\.(csv|xlsx)$/i, "") + ".xlsx";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function buildTransactionUrl(
  filter: DashboardFilter,
  offset: number,
  limit: number,
) {
  const params = new URLSearchParams({
    from: filter.from,
    to: filter.to,
    offset: String(offset),
    limit: String(limit),
  });
  if (filter.outlet) params.set("outlet", filter.outlet);
  if (filter.merchant) params.set("merchant", filter.merchant);
  if (filter.variant) params.set("variant", filter.variant);
  return `/api/dashboard/transactions?${params.toString()}`;
}

async function fetchTransactionPage(
  filter: DashboardFilter,
  offset: number,
  limit: number,
) {
  const res = await fetch(buildTransactionUrl(filter, offset, limit), {
    cache: "no-store",
  });
  const data = (await res.json()) as TransactionPage;
  if (!res.ok) throw new Error(data.error ?? "Gagal memuat detail transaksi");
  return data;
}

function getViewportPageSize() {
  if (typeof window === "undefined") return 30;
  const visibleRows = Math.ceil(window.innerHeight / 44);
  return Math.min(100, Math.max(20, visibleRows * 2));
}

const DetailTransactions = memo(function DetailTransactions({
  filter,
}: {
  filter: DashboardFilter;
}) {
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingRef = useRef(false);
  const [isActive, setIsActive] = useState(false);
  const [rows, setRows] = useState<DetailRow[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [pageSize, setPageSize] = useState(30);

  const queryKey = `${filter.from}|${filter.to}|${filter.outlet}|${filter.merchant}|${filter.variant}`;

  useEffect(() => {
    setPageSize(getViewportPageSize());
  }, []);

  useEffect(() => {
    setRows([]);
    setOffset(0);
    setHasMore(true);
    setLoading(false);
    loadingRef.current = false;
    setError("");
    setIsActive(false);
  }, [queryKey]);

  useEffect(() => {
    const target = sectionRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setIsActive(true);
      },
      { rootMargin: "300px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [queryKey]);

  const loadMore = useCallback(async () => {
    if (!isActive || loadingRef.current || !hasMore) return;
    loadingRef.current = true;
    setLoading(true);
    setError("");
    try {
      const page = await fetchTransactionPage(filter, offset, pageSize);
      setRows((current) => {
        const seen = new Set(current.map((row) => row.id));
        return [...current, ...page.rows.filter((row) => !seen.has(row.id))];
      });
      setOffset(page.nextOffset);
      setHasMore(page.hasMore);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat detail transaksi",
      );
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [filter, hasMore, isActive, offset, pageSize]);

  useEffect(() => {
    if (isActive && rows.length === 0 && hasMore && !loading) void loadMore();
  }, [hasMore, isActive, loadMore, loading, rows.length]);

  useEffect(() => {
    const target = sentinelRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void loadMore();
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [loadMore]);

  return (
    <div ref={sectionRef} className="card p-3">
      <div className="flex justify-between items-center gap-3 mb-2">
        <h3 className="text-sm font-semibold">Detail Transaksi</h3>
        <span className="text-xs" style={{ color: "var(--muted)" }}>
          {rows.length
            ? `${rows.length} dimuat`
            : isActive
              ? "Memuat..."
              : "Belum dimuat"}
        </span>
      </div>
      <div className="space-y-2 sm:hidden">
        {rows.map((r) => (
          <div
            key={r.id}
            className="rounded-xl bg-slate-50/90 p-3 space-y-1.5 text-xs dark:bg-slate-800/45"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate text-slate-950 dark:text-white">
                  {r.product_variants?.name}
                </div>
                <div className="tabular-nums" style={{ color: "var(--muted)" }}>
                  {isoToWIBDisplay(r.transaction_date)} · {r.outlets?.name}
                </div>
              </div>
              <MerchantBadge
                name={r.food_merchants?.name}
                color={r.food_merchants?.color}
              />
            </div>
            <div className="grid grid-cols-2 gap-1 tabular-nums">
              <div><span style={{ color: "var(--muted)" }}>Order: </span>{r.order_number ?? "-"}</div>
              <div className="text-right"><span style={{ color: "var(--muted)" }}>Qty: </span><strong>{r.qty}</strong></div>
              <div><span style={{ color: "var(--muted)" }}>Omset: </span>{formatIDR(getGross(r))}</div>
              <div className="text-right font-bold">{formatIDR(r.net_profit)}</div>
            </div>
          </div>
        ))}
        {isActive && !loading && !error && !rows.length && (
          <EmptyState
            embedded
            title="Belum ada transaksi"
            description="Belum ada transaksi pada rentang ini."
          />
        )}
      </div>
      <div className="hidden sm:block overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>No. Pesanan</th>
              <th>Outlet</th>
              <th>Merchant</th>
              <th>Produk</th>
              <th className="text-right">Qty</th>
              <th className="text-right">Harga</th>
              <th className="text-right">Omset</th>
              <th className="text-right">Potongan</th>
              <th className="text-right">Net</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="tabular-nums">{isoToWIBDisplay(r.transaction_date)}</td>
                <td className="tabular-nums">{r.order_number ?? "-"}</td>
                <td>{r.outlets?.name}</td>
                <td>
                  <MerchantBadge
                    name={r.food_merchants?.name}
                    color={r.food_merchants?.color}
                  />
                </td>
                <td>{r.product_variants?.name}</td>
                <td className="text-right tabular-nums">{r.qty}</td>
                <td className="text-right tabular-nums">{formatIDR(r.initial_price)}</td>
                <td className="text-right tabular-nums">{formatIDR(getGross(r))}</td>
                <td className="text-right tabular-nums">{formatIDR(r.deduction_fee)}</td>
                <td className="text-right font-medium tabular-nums">
                  {formatIDR(r.net_profit)}
                </td>
              </tr>
            ))}
            {isActive && !loading && !error && !rows.length && (
              <tr>
                <td colSpan={10} className="p-3">
                  <EmptyState
                    embedded
                    title="Belum ada transaksi"
                    description="Belum ada transaksi pada rentang ini."
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {error && (
        <div className="mt-3 text-sm text-red-600 dark:text-red-300">
          {error}
        </div>
      )}
      <div
        ref={sentinelRef}
        className="h-8 flex items-center justify-center text-xs"
        style={{ color: "var(--muted)" }}
      >
        {loading
          ? "Memuat detail..."
          : hasMore && rows.length
            ? "Scroll untuk memuat lagi"
            : rows.length
              ? "Semua detail sudah dimuat"
              : ""}
      </div>
    </div>
  );
});

type KPIVariant =
  | "default"
  | "gross"
  | "fee"
  | "percent"
  | "net"
  | "ad"
  | "clean";

const KPI_VARIANTS: Record<KPIVariant, { card: string; value: string }> = {
  default: {
    card: "",
    value: "",
  },
  gross: {
    card: "border-l-4 border-l-blue-500 bg-blue-50/70 dark:bg-blue-950/20",
    value: "text-blue-700 dark:text-blue-300",
  },
  fee: {
    card: "border-l-4 border-l-amber-500 bg-amber-50/80 dark:bg-amber-950/20",
    value: "text-amber-700 dark:text-amber-300",
  },
  percent: {
    card: "border-l-4 border-l-cyan-500 bg-cyan-50/80 dark:bg-cyan-950/20",
    value: "text-cyan-700 dark:text-cyan-300",
  },
  net: {
    card: "border-l-4 border-l-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/20",
    value: "text-emerald-700 dark:text-emerald-300",
  },
  ad: {
    card: "border-l-4 border-l-orange-500 bg-orange-50/80 dark:bg-orange-950/20",
    value: "text-orange-700 dark:text-orange-300",
  },
  clean: {
    card: "border-l-4 border-l-violet-500 bg-violet-50/80 dark:bg-violet-950/20",
    value: "text-violet-700 dark:text-violet-300",
  },
};

function KPI({
  title,
  value,
  variant = "default",
}: {
  title: string;
  value: string;
  variant?: KPIVariant;
}) {
  const tone = KPI_VARIANTS[variant];
  return (
    <div className={`card px-3 py-2.5 ${tone.card}`}>
      <div
        className="text-[10px] sm:text-xs uppercase tracking-wide"
        style={{ color: "var(--muted)" }}
      >
        {title}
      </div>
      <div
        className={`mt-0.5 text-sm sm:text-lg font-bold leading-tight break-words ${tone.value}`}
      >
        {value}
      </div>
    </div>
  );
}
