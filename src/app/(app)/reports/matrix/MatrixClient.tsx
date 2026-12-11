"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { formatIDR } from "@/lib/utils";
import { addMonths, subMonths, addWeeks, subWeeks } from "date-fns";
import { ChevronLeft, ChevronRight, Calendar, DollarSign, Wallet } from "lucide-react";
import { todayWIBKey } from "@/lib/date";
import { useRouter, usePathname } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  computeMatrixRange,
  shiftMatrixDateKey,
  type MerchantGroup,
  type MetricType,
  type PeriodType,
} from "./matrixUtils";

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
  const [currentDateKey, setCurrentDateKey] = useState<string>(
    () => initialDateKey ?? todayWIBKey(),
  );

  const [data, setData] = useState<MerchantGroup[]>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const loadedRangeRef = useRef<string | null>(
    initialFrom && initialTo && initialError === null
      ? `${initialFrom}:${initialTo}`
      : null,
  );
  const abortControllerRef = useRef<AbortController | null>(null);

  const { from, to, columns, periodLabel } = useMemo(
    () => computeMatrixRange(currentDateKey, periodType),
    [currentDateKey, periodType],
  );
  const groupBy = "day";

  // Sinkronisasi state ke URL secara client-only (tanpa memicu server re-render).
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      params.set("period", periodType);
      params.set("metric", metricType);
      params.set("date", currentDateKey);
      const nextQuery = params.toString();
      const currentQuery = window.location.search.replace(/^\?/, "");
      if (nextQuery !== currentQuery) {
        window.history.replaceState(window.history.state, "", `${pathname}?${nextQuery}`);
      }
    } catch {
      // Abaikan jika history API tidak tersedia
    }
  }, [periodType, metricType, currentDateKey, pathname]);

  function handleReset() {
    setPeriodType("weekly");
    setMetricType("gross");
    setCurrentDateKey(todayWIBKey());
  }

  const loadData = useCallback(async () => {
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
      const json = await res.json();
      setData(json || []);
      loadedRangeRef.current = `${from}:${to}`;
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
    if (merchantId !== "ALL") params.set("merchant", merchantId);
    if (outletId !== "ALL") params.set("outlet", outletId);
    params.set("from", filterFrom);
    params.set("to", filterTo);

    router.push(`/transactions?${params.toString()}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
        {/* Period Type Selection */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
          <button
            onClick={() => setPeriodType("weekly")}
            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${periodType === "weekly" ? "bg-white dark:bg-slate-700 shadow text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            Mingguan
          </button>
          <button
            onClick={() => setPeriodType("monthly")}
            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${periodType === "monthly" ? "bg-white dark:bg-slate-700 shadow text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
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
          <div className="flex items-center gap-3">
            <button
              onClick={handlePrev}
              className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-[140px] justify-center text-slate-700 dark:text-slate-200 font-medium">
              <Calendar className="w-4 h-4 text-slate-400" />
              {periodLabel}
            </div>
            <button
              onClick={handleNext}
              className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Metric Toggle */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
          <button
            onClick={() => setMetricType("gross")}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${metricType === "gross" ? "bg-white dark:bg-slate-700 shadow text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            <Wallet className="w-4 h-4" />
            Omset
          </button>
          <button
            onClick={() => setMetricType("net")}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${metricType === "net" ? "bg-white dark:bg-slate-700 shadow text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            <DollarSign className="w-4 h-4" />
            Net Profit
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden relative z-0">
        {loading ? (
          <div className="p-6 space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : error ? (
          <div className="bg-red-50 dark:bg-red-900/10 p-4 rounded-none">
            <ErrorState message={error} onRetry={() => void loadData()} />
          </div>
        ) : data.length === 0 ? (
          <div className="p-4">
            <EmptyState title="Tidak ada data transaksi" description="Tidak ada data transaksi pada periode ini." />
          </div>
        ) : (
          <div className="overflow-auto max-h-[calc(100vh-280px)]">
            <div className="sm:hidden px-3 py-1 text-[11px] bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-center font-medium">
              ← Geser ke kanan untuk melihat rincian tanggal →
            </div>
            <table className="w-full text-xs sm:text-sm text-left border-collapse">
              <thead>
                <tr>
                  <th className="sticky top-0 left-0 z-30 bg-slate-800 text-white p-2 sm:p-3 font-semibold min-w-[110px] max-w-[110px] sm:min-w-[200px] sm:max-w-none border-b border-r border-slate-700 truncate">
                    MERCHANT / OUTLET
                  </th>
                  <th className="sticky top-0 left-[110px] sm:left-[200px] z-30 bg-slate-700 text-white p-2 sm:p-3 font-semibold min-w-[100px] sm:min-w-[140px] border-b border-r border-slate-600 text-right">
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
                        <td
                          className="sticky left-0 z-10 bg-slate-200 dark:bg-slate-800 p-2 font-bold text-slate-900 dark:text-white border-b border-r border-slate-300 dark:border-slate-700 min-w-[110px] max-w-[110px] sm:min-w-[200px] sm:max-w-none truncate"
                          style={{ color: group.merchant_color || "inherit" }}
                        >
                          {group.merchant_name}
                        </td>
                        <td
                          onClick={() => handleCellClick(group.merchant_id, "ALL", "ALL")}
                          className="sticky left-[110px] sm:left-[200px] z-10 bg-slate-200 dark:bg-slate-800 p-2 font-bold text-right border-b border-r border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white cursor-pointer hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors"
                        >
                          {formatIDR(mTotal?.total ?? 0)}
                        </td>
                        {columns.map((c) => {
                          const colTotal = mTotal?.byColumn[c.key] ?? 0;
                          return (
                            <td
                              key={`header-${c.key}`}
                              onClick={() => handleCellClick(group.merchant_id, "ALL", c.key)}
                              className="p-2 font-semibold text-right border-b border-r border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700/50 transition-colors"
                            >
                              {colTotal === 0 ? "-" : formatIDR(colTotal)}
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
                            <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 p-2 sm:p-3 font-medium border-b border-r border-slate-200 dark:border-slate-700 min-w-[110px] max-w-[110px] sm:min-w-[200px] sm:max-w-none truncate">
                              {outlet.outlet_name}
                            </td>
                            <td
                              onClick={() =>
                                handleCellClick(
                                  group.merchant_id,
                                  outlet.outlet_id,
                                  "ALL",
                                )
                              }
                              className="sticky left-[110px] sm:left-[200px] z-10 bg-slate-50 dark:bg-slate-800 p-2 sm:p-3 font-semibold text-right border-b border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                            >
                              {formatIDR(rowTotal)}
                            </td>
                            {columns.map((c) => {
                              const val =
                                outlet.time_data?.[c.key]?.[metricType] || 0;
                              return (
                                <td
                                  key={c.key}
                                  onClick={() =>
                                    handleCellClick(
                                      group.merchant_id,
                                      outlet.outlet_id,
                                      c.key,
                                    )
                                  }
                                  className={`p-2 sm:p-3 text-right border-b border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700/50 transition-colors ${
                                    val === 0
                                      ? "text-slate-300 dark:text-slate-700 bg-slate-50/50 dark:bg-slate-900/50"
                                      : "text-slate-700 dark:text-slate-300"
                                  }`}
                                >
                                  {val === 0 ? "-" : formatIDR(val)}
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
                  <td className="sticky bottom-0 left-0 z-30 bg-emerald-600 text-white p-2 sm:p-3 font-bold border-t-2 border-emerald-700 border-r text-right min-w-[110px] max-w-[110px] sm:min-w-[200px] sm:max-w-none">
                    TOTAL OMSET
                  </td>
                  <td
                    onClick={() => handleCellClick("ALL", "ALL", "ALL")}
                    className="sticky bottom-0 left-[110px] sm:left-[200px] z-30 bg-emerald-600 text-emerald-50 p-2 sm:p-3 font-bold text-right border-t-2 border-emerald-700 border-r cursor-pointer hover:bg-emerald-500 transition-colors"
                  >
                    {formatIDR(grandTotal)}
                  </td>
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      onClick={() => handleCellClick("ALL", "ALL", c.key)}
                      className="sticky bottom-0 z-20 bg-emerald-600 text-white p-2 sm:p-3 font-semibold text-right border-t-2 border-emerald-700 border-r min-w-[80px] sm:min-w-[110px] cursor-pointer hover:bg-emerald-500 transition-colors"
                    >
                      {colTotals[c.key] === 0
                        ? "-"
                        : formatIDR(colTotals[c.key])}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
