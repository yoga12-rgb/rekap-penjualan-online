"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { formatIDR } from "@/lib/utils";
import { addMonths, subMonths, addWeeks, subWeeks } from "date-fns";
import { ChevronLeft, ChevronRight, Calendar, DollarSign, Wallet } from "lucide-react";
import { todayWIBKey } from "@/lib/date";
import { useRouter, usePathname } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { BackToTop } from "@/components/ui/BackToTop";
import { Skeleton } from "@/components/ui/Skeleton";
import { MerchantBadge } from "@/components/MerchantBadge";
import { copyPersistentUrlParams } from "@/lib/urlParams";
import { recordVisitedHref } from "@/lib/routeMemory";
import { dispatchNavStart } from "@/lib/navProgress";
import {
  computeMatrixRange,
  shiftMatrixDateKey,
  type MerchantGroup,
  type MetricType,
  type PeriodType,
} from "./matrixUtils";

const MATRIX_CACHE_TTL_MS = 60_000;
const MATRIX_CACHE_MAX_ENTRIES = 20;
const MATRIX_CLIENT_CACHE = new Map<
  string,
  { data: MerchantGroup[]; savedAt: number }
>();

function readMatrixCache(key: string): MerchantGroup[] | null {
  const entry = MATRIX_CLIENT_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > MATRIX_CACHE_TTL_MS) {
    MATRIX_CLIENT_CACHE.delete(key);
    return null;
  }
  return entry.data;
}

function writeMatrixCache(key: string, data: MerchantGroup[]) {
  if (MATRIX_CLIENT_CACHE.has(key)) {
    MATRIX_CLIENT_CACHE.delete(key);
  }
  MATRIX_CLIENT_CACHE.set(key, { data, savedAt: Date.now() });
  while (MATRIX_CLIENT_CACHE.size > MATRIX_CACHE_MAX_ENTRIES) {
    const oldestKey = MATRIX_CLIENT_CACHE.keys().next().value;
    if (oldestKey === undefined) break;
    MATRIX_CLIENT_CACHE.delete(oldestKey);
  }
}

export default function MatrixClient({
  initialData = [],
  initialPeriod = "weekly",
  initialMetric = "gross",
  initialDateKey,
  initialFrom,
  initialTo,
  initialError = null,
}: {
  initialData?: MerchantGroup[];
  initialPeriod?: PeriodType;
  initialMetric?: MetricType;
  initialDateKey?: string;
  initialFrom?: string;
  initialTo?: string;
  initialError?: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const [periodType, setPeriodType] = useState<PeriodType>(initialPeriod);
  const [metricType, setMetricType] = useState<MetricType>(initialMetric);
  const [mobileView, setMobileView] = useState<"cards" | "table">("cards");
  const [currentDateKey, setCurrentDateKey] = useState<string>(
    () => initialDateKey ?? todayWIBKey(),
  );
  const initialDateValueRef = useRef<string>(initialDateKey ?? "");

  const [data, setData] = useState<MerchantGroup[]>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const loadedRangeRef = useRef<string | null>(
    initialFrom && initialTo && initialError === null
      ? `${initialFrom}:${initialTo}`
      : null,
  );
  const abortControllerRef = useRef<AbortController | null>(null);

  // Simpan initialData SSR ke cache client agar navigasi kembali/ganti periode terasa instan.
  useEffect(() => {
    if (initialFrom && initialTo && initialError === null) {
      writeMatrixCache(`${initialFrom}:${initialTo}`, initialData);
    }
  }, [initialData, initialFrom, initialTo, initialError]);

  const { from, to, columns, periodLabel } = useMemo(
    () => computeMatrixRange(currentDateKey, periodType),
    [currentDateKey, periodType],
  );
  const groupBy = "day";

  // Sinkronisasi URL hanya saat user mengubah filter atau URL sudah memakai query param,
  // supaya URL default `/reports/matrix` tetap kanonis dan cache-hit di Client Router Cache.
  useEffect(() => {
    try {
      const currentQuery = window.location.search.replace(/^\?/, "");
      const isInitialUnchanged =
        periodType === initialPeriod &&
        metricType === initialMetric &&
        (initialDateValueRef.current
          ? currentDateKey === initialDateValueRef.current
          : true);

      if (!currentQuery && isInitialUnchanged) {
        return;
      }

      const params = new URLSearchParams(window.location.search);
      params.set("period", periodType);
      params.set("metric", metricType);
      params.set("date", currentDateKey);
      const nextQuery = params.toString();
      if (nextQuery !== currentQuery) {
        window.history.replaceState(
          window.history.state,
          "",
          `${pathname}?${nextQuery}`,
        );
        recordVisitedHref(pathname, nextQuery);
      }
    } catch {
      // Abaikan jika history API tidak tersedia
    }
  }, [
    periodType,
    metricType,
    currentDateKey,
    initialPeriod,
    initialMetric,
    pathname,
  ]);

  function handleReset() {
    setPeriodType("weekly");
    setMetricType("gross");
    setCurrentDateKey(todayWIBKey());
  }

  const loadData = useCallback(async (bypassCache = false) => {
    const rangeKey = `${from}:${to}`;
    if (!bypassCache) {
      const cached = readMatrixCache(rangeKey);
      if (cached) {
        setData(cached);
        setError(null);
        setLoading(false);
        loadedRangeRef.current = rangeKey;
        return;
      }
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/reports/matrix?from=${from}&to=${to}&group_by=${groupBy}`,
        { signal: controller.signal },
      );
      if (!res.ok) throw new Error("Failed to fetch matrix data");
      const json = (await res.json()) || [];
      writeMatrixCache(rangeKey, json);
      setData(json);
      loadedRangeRef.current = rangeKey;
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      loadedRangeRef.current = null;
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
      }
    }
  }, [from, to, groupBy]);

  useEffect(() => {
    const rangeKey = `${from}:${to}`;
    if (loadedRangeRef.current === rangeKey) {
      return;
    }
    void loadData();

    return () => {
      abortControllerRef.current?.abort();
    };
  }, [from, to, loadData]);

  const handlePrev = () => {
    if (periodType === "weekly") {
      setCurrentDateKey((key) => shiftMatrixDateKey(key, (d) => subWeeks(d, 1)));
    } else {
      setCurrentDateKey((key) => shiftMatrixDateKey(key, (d) => subMonths(d, 1)));
    }
  };

  const handleNext = () => {
    if (periodType === "weekly") {
      setCurrentDateKey((key) => shiftMatrixDateKey(key, (d) => addWeeks(d, 1)));
    } else {
      setCurrentDateKey((key) => shiftMatrixDateKey(key, (d) => addMonths(d, 1)));
    }
  };

  const { colTotals, grandTotal, merchantTotals } = useMemo(() => {
    const totals: Record<string, number> = {};
    columns.forEach((c) => {
      totals[c.key] = 0;
    });

    const mTotals = new Map<
      string,
      { total: number; byColumn: Record<string, number> }
    >();
    let grand = 0;

    for (const group of data) {
      let groupTotal = 0;
      const byCol: Record<string, number> = {};
      for (const c of columns) byCol[c.key] = 0;

      for (const outlet of group.outlets ?? []) {
        groupTotal +=
          metricType === "gross" ? outlet.total_gross : outlet.total_net;
        for (const c of columns) {
          const val = outlet.time_data?.[c.key]?.[metricType] || 0;
          byCol[c.key] += val;
          totals[c.key] += val;
        }
      }

      grand += groupTotal;
      mTotals.set(group.merchant_id, { total: groupTotal, byColumn: byCol });
    }

    return { colTotals: totals, grandTotal: grand, merchantTotals: mTotals };
  }, [data, columns, metricType]);

  const handleCellClick = (
    merchantId: string | "ALL",
    outletId: string | "ALL",
    timeKey: string | "ALL",
  ) => {
    let filterFrom = from;
    let filterTo = to;

    if (timeKey !== "ALL") {
      filterFrom = timeKey;
      filterTo = timeKey;
    }

    const params = new URLSearchParams();
    copyPersistentUrlParams(
      new URLSearchParams(window.location.search),
      params,
    );
    params.set("from", filterFrom);
    params.set("to", filterTo);
    if (outletId !== "ALL") params.set("outlet", outletId);
    if (merchantId !== "ALL") params.set("merchant", merchantId);

    const targetHref = `/transactions?${params.toString()}`;
    dispatchNavStart(targetHref);
    router.push(targetHref);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="card flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 p-3 sm:p-4">
        {/* Period Type Selection */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setPeriodType("weekly")}
            aria-pressed={periodType === "weekly"}
            className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${periodType === "weekly" ? "bg-white dark:bg-slate-700 shadow text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            Mingguan
          </button>
          <button
            type="button"
            onClick={() => setPeriodType("monthly")}
            aria-pressed={periodType === "monthly"}
            className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${periodType === "monthly" ? "bg-white dark:bg-slate-700 shadow text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            Bulanan
          </button>
        </div>

        {/* Date Navigator */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn-ghost h-9 px-2.5 text-xs sm:text-sm"
            onClick={handleReset}
            title="Reset filter ke default"
          >
            Reset
          </button>
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Periode sebelumnya"
              title="Periode sebelumnya"
              className="p-2 hover:bg-[var(--hover)] rounded-full transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-[140px] justify-center font-medium text-sm sm:text-base">
              <Calendar className="w-4 h-4" style={{ color: "var(--muted)" }} aria-hidden />
              {periodLabel}
            </div>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Periode berikutnya"
              title="Periode berikutnya"
              className="p-2 hover:bg-[var(--hover)] rounded-full transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Metric Toggle */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setMetricType("gross")}
            aria-pressed={metricType === "gross"}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${metricType === "gross" ? "bg-white dark:bg-slate-700 shadow text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            <Wallet className="w-4 h-4" aria-hidden />
            Omset
          </button>
          <button
            type="button"
            onClick={() => setMetricType("net")}
            aria-pressed={metricType === "net"}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${metricType === "net" ? "bg-white dark:bg-slate-700 shadow text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            <DollarSign className="w-4 h-4" aria-hidden />
            Net Profit
          </button>
        </div>
      </div>

      {/* Mobile view switcher */}
      <div className="flex items-center justify-between gap-2 sm:hidden">
        <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
          Tampilan mobile
        </span>
        <div className="inline-flex items-center gap-1 rounded-xl border p-0.5" style={{ borderColor: "var(--border)", backgroundColor: "var(--card)" }}>
          <button
            type="button"
            onClick={() => setMobileView("cards")}
            aria-pressed={mobileView === "cards"}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              mobileView === "cards"
                ? "bg-brand text-white"
                : "text-slate-700 hover:bg-[var(--hover)] dark:text-slate-300"
            }`}
          >
            Ringkas
          </button>
          <button
            type="button"
            onClick={() => setMobileView("table")}
            aria-pressed={mobileView === "table"}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              mobileView === "table"
                ? "bg-brand text-white"
                : "text-slate-700 hover:bg-[var(--hover)] dark:text-slate-300"
            }`}
          >
            Tabel
          </button>
        </div>
      </div>

      <div className="card overflow-hidden relative z-0">
        {loading ? (
          <div className="p-6 space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : error ? (
          <div className="bg-red-50 dark:bg-red-900/10 p-4 rounded-none">
            <ErrorState message={error} onRetry={() => void loadData(true)} />
          </div>
        ) : data.length === 0 ? (
          <div className="p-4">
            <EmptyState embedded title="Tidak ada data transaksi" description="Tidak ada data transaksi pada periode ini." />
          </div>
        ) : (
          <>
            {/* Mobile Ringkas Cards */}
            {mobileView === "cards" && (
              <div className="sm:hidden p-3 space-y-3">
                <button
                  type="button"
                  onClick={() => handleCellClick("ALL", "ALL", "ALL")}
                  className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-3 flex items-center justify-between text-left transition"
                >
                  <span className="text-xs font-semibold uppercase tracking-wide">
                    {metricType === "gross" ? "Total Omset" : "Total Net Profit"}
                  </span>
                  <span className="text-base font-bold tabular-nums">
                    {formatIDR(grandTotal)}
                  </span>
                </button>

                {data.map((group) => {
                  const mTotal = merchantTotals.get(group.merchant_id);
                  return (
                    <div
                      key={group.merchant_id}
                      className="rounded-xl bg-slate-50/90 overflow-hidden dark:bg-slate-800/45"
                    >
                      <div
                        className="flex items-center justify-between gap-2 px-3 py-2.5 border-b"
                        style={{
                          borderColor: "var(--border)",
                          backgroundColor: "color-mix(in oklab, var(--hover) 55%, var(--card))",
                        }}
                      >
                        <MerchantBadge
                          name={group.merchant_name}
                          color={group.merchant_color}
                          solid
                        />
                        <button
                          type="button"
                          onClick={() => handleCellClick(group.merchant_id, "ALL", "ALL")}
                          className="text-sm font-bold tabular-nums hover:underline"
                        >
                          {formatIDR(mTotal?.total ?? 0)}
                        </button>
                      </div>
                      <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                        {group.outlets?.map((outlet) => {
                          const rowTotal =
                            metricType === "gross"
                              ? outlet.total_gross
                              : outlet.total_net;
                          const activeDays = columns.filter(
                            (c) => (outlet.time_data?.[c.key]?.[metricType] || 0) > 0,
                          );
                          return (
                            <div key={outlet.outlet_id} className="p-3 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold truncate">
                                  {outlet.outlet_name}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCellClick(
                                      group.merchant_id,
                                      outlet.outlet_id,
                                      "ALL",
                                    )
                                  }
                                  className="text-sm font-bold tabular-nums shrink-0 hover:underline"
                                >
                                  {formatIDR(rowTotal)}
                                </button>
                              </div>
                              {activeDays.length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {activeDays.map((c) => {
                                    const val =
                                      outlet.time_data?.[c.key]?.[metricType] || 0;
                                    return (
                                      <button
                                        key={c.key}
                                        type="button"
                                        onClick={() =>
                                          handleCellClick(
                                            group.merchant_id,
                                            outlet.outlet_id,
                                            c.key,
                                          )
                                        }
                                        className="rounded-lg bg-[var(--card)] px-2 py-1 text-[11px] leading-tight text-left transition hover:bg-[var(--hover)]"
                                        style={{ boxShadow: "var(--shadow-control)" }}
                                      >
                                        <span className="block" style={{ color: "var(--muted)" }}>
                                          {c.label}
                                        </span>
                                        <span className="font-semibold tabular-nums">
                                          {formatIDR(val)}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div className="text-xs" style={{ color: "var(--muted)" }}>
                                  Tidak ada transaksi pada periode ini
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div
              className={`overflow-auto max-h-[calc(100vh-280px)] ${
                mobileView === "cards" ? "hidden sm:block" : "block"
              }`}
            >
              <div className="sm:hidden px-3 py-1 text-[11px] bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-center font-medium">
                ← Geser ke kanan untuk melihat rincian tanggal →
              </div>
              <table className="w-full text-xs sm:text-sm text-left border-collapse">
                <thead>
                  <tr>
                    <th className="sticky top-0 left-0 z-30 bg-slate-800 text-white p-2 sm:p-3 font-semibold min-w-[120px] max-w-[140px] sm:min-w-[200px] sm:max-w-none border-b border-r border-slate-700 truncate">
                      MERCHANT / OUTLET
                    </th>
                    <th className="sticky top-0 left-[120px] sm:left-[200px] z-30 bg-slate-700 text-white p-2 sm:p-3 font-semibold min-w-[100px] sm:min-w-[140px] border-b border-r border-slate-600 text-right">
                      TOTAL
                    </th>
                    {columns.map((c) => (
                      <th
                        key={c.key}
                        className="sticky top-0 z-20 bg-slate-700 text-white p-2 sm:p-3 font-medium min-w-[80px] sm:min-w-[110px] text-center border-b border-r border-slate-600"
                      >
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.map((group) => {
                    const mTotal = merchantTotals.get(group.merchant_id);
                    return (
                      <React.Fragment key={group.merchant_id}>
                        {/* Merchant Header Row */}
                        <tr className="bg-slate-100 dark:bg-slate-800/80">
                          <td className="sticky left-0 z-10 bg-slate-200 dark:bg-slate-800 p-2 font-bold border-b border-r border-slate-300 dark:border-slate-700 min-w-[120px] max-w-[140px] sm:min-w-[200px] sm:max-w-none">
                            <MerchantBadge
                              name={group.merchant_name}
                              color={group.merchant_color}
                              solid
                            />
                          </td>
                          <td className="sticky left-[120px] sm:left-[200px] z-10 bg-slate-200 dark:bg-slate-800 p-0 font-bold text-right border-b border-r border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white">
                            <button
                              type="button"
                              onClick={() => handleCellClick(group.merchant_id, "ALL", "ALL")}
                              className="w-full h-full p-2 text-right tabular-nums hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                            >
                              {formatIDR(mTotal?.total ?? 0)}
                            </button>
                          </td>
                          {columns.map((c) => {
                            const colTotal = mTotal?.byColumn[c.key] ?? 0;
                            return (
                              <td
                                key={`header-${c.key}`}
                                className="p-0 font-semibold text-right border-b border-r border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleCellClick(group.merchant_id, "ALL", c.key)}
                                  className="w-full h-full p-2 text-right tabular-nums hover:bg-slate-200 dark:hover:bg-slate-700/50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                                >
                                  {colTotal === 0 ? "-" : formatIDR(colTotal)}
                                </button>
                              </td>
                            );
                          })}
                        </tr>

                        {/* Outlets Rows */}
                        {group.outlets?.map((outlet) => {
                          const rowTotal =
                            metricType === "gross"
                              ? outlet.total_gross
                              : outlet.total_net;
                          return (
                            <tr
                              key={outlet.outlet_id}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                            >
                              <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 p-2 sm:p-3 font-medium border-b border-r border-slate-200 dark:border-slate-700 min-w-[120px] max-w-[140px] sm:min-w-[200px] sm:max-w-none truncate">
                                {outlet.outlet_name}
                              </td>
                              <td className="sticky left-[120px] sm:left-[200px] z-10 bg-slate-50 dark:bg-slate-800 p-0 font-semibold text-right border-b border-r border-slate-200 dark:border-slate-700">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCellClick(
                                      group.merchant_id,
                                      outlet.outlet_id,
                                      "ALL",
                                    )
                                  }
                                  className="w-full h-full p-2 sm:p-3 text-right tabular-nums hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                                >
                                  {formatIDR(rowTotal)}
                                </button>
                              </td>
                              {columns.map((c) => {
                                const val =
                                  outlet.time_data?.[c.key]?.[metricType] || 0;
                                return (
                                  <td
                                    key={c.key}
                                    className={`p-0 text-right border-b border-r border-slate-200 dark:border-slate-700 ${
                                      val === 0
                                        ? "text-slate-400 dark:text-slate-600 bg-slate-50/50 dark:bg-slate-900/50"
                                        : "text-slate-700 dark:text-slate-300"
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCellClick(
                                          group.merchant_id,
                                          outlet.outlet_id,
                                          c.key,
                                        )
                                      }
                                      className="w-full h-full p-2 sm:p-3 text-right tabular-nums hover:bg-slate-200 dark:hover:bg-slate-700/50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                                    >
                                      {val === 0 ? "-" : formatIDR(val)}
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="sticky bottom-0 left-0 z-30 bg-emerald-600 text-white p-2 sm:p-3 font-bold border-t-2 border-emerald-700 border-r text-right min-w-[120px] max-w-[140px] sm:min-w-[200px] sm:max-w-none">
                      {metricType === "gross" ? "TOTAL OMSET" : "TOTAL NET PROFIT"}
                    </td>
                    <td className="sticky bottom-0 left-[120px] sm:left-[200px] z-30 bg-emerald-600 text-emerald-50 p-0 font-bold text-right border-t-2 border-emerald-700 border-r">
                      <button
                        type="button"
                        onClick={() => handleCellClick("ALL", "ALL", "ALL")}
                        className="w-full h-full p-2 sm:p-3 text-right tabular-nums hover:bg-emerald-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
                      >
                        {formatIDR(grandTotal)}
                      </button>
                    </td>
                    {columns.map((c) => (
                      <td
                        key={c.key}
                        className="sticky bottom-0 z-20 bg-emerald-600 text-white p-0 font-semibold text-right border-t-2 border-emerald-700 border-r min-w-[80px] sm:min-w-[110px]"
                      >
                        <button
                          type="button"
                          onClick={() => handleCellClick("ALL", "ALL", c.key)}
                          className="w-full h-full p-2 sm:p-3 text-right tabular-nums hover:bg-emerald-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
                        >
                          {colTotals[c.key] === 0
                            ? "-"
                            : formatIDR(colTotals[c.key])}
                        </button>
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>
      <BackToTop />
    </div>
  );
}
