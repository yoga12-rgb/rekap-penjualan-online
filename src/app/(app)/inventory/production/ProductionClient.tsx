"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Factory,
  History,
  PackagePlus,
  TrendingUp,
} from "lucide-react";
import { toast } from "@/components/Toast";
import { BackToTop } from "@/components/ui/BackToTop";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { RefreshButton } from "@/components/ui/RefreshButton";
import type {
  CachedInvCategoryRow,
  CachedInvProductRow,
  CachedLocationRow,
} from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import {
  loadOpenRestockRequestsAction,
  loadProductionForecastAction,
  loadProductionHistoryAction,
  loadProductionPlanVsActualAction,
  loadQuickWinsAnalyticsAction,
  loadWasteValuationAction,
  type OpenRestockRequestItem,
  type PlanVsActualActuals,
  type ProductionHistoryRow,
  type QuickWinsAnalyticsReport,
  type WasteValuationReport,
} from "./actions";
import {
  roundPlanQuantitiesForKitchen,
  type KitchenOrderConfig,
} from "./kitchenOrder";
import { ProductionAnalyticsTab } from "./ProductionAnalyticsTab";
import {
  computeProductionPlan,
  filterProductionPlanCategories,
  filterProductionPlanProducts,
  type ForecastInputs,
  type ForecastProduct,
  type ProductionShift,
} from "./productionForecast";
import { ProductionFormTab } from "./ProductionFormTab";
import { ProductionHistoryTab } from "./ProductionHistoryTab";
import { ProductionPlanTab, type PlanRowWithFinal } from "./ProductionPlanTab";
import { StockEntryFormTab } from "./StockEntryFormTab";

export type ProductionTabKey =
  | "rencana"
  | "produksi"
  | "stok-masuk"
  | "riwayat"
  | "analitik";

const TABS: Array<{
  key: ProductionTabKey;
  label: string;
  icon: typeof TrendingUp;
}> = [
  { key: "rencana", label: "Rencana Produksi", icon: TrendingUp },
  { key: "produksi", label: "Catat Produksi", icon: Factory },
  { key: "stok-masuk", label: "Stok Masuk", icon: PackagePlus },
  { key: "riwayat", label: "Riwayat Produksi", icon: History },
  { key: "analitik", label: "Analitik & Waste", icon: BarChart3 },
];

export function ProductionClient({
  isAdmin,
  myOutletId,
  initialTab,
  initialSession,
  initialTodayDate,
  initialNowWibLocal,
  locations,
  categories,
  products,
  initialForecastInputs,
  initialKitchenConfig,
  initialForecastError,
  initialHistoryRows,
  initialHistoryError,
  initialOpenRestockRequests,
  initialActuals,
  initialWasteReport,
  initialWasteError,
  initialQuickWinsReport,
  masterError,
}: {
  isAdmin: boolean;
  myOutletId: string | null;
  initialTab: ProductionTabKey;
  initialSession: { date: string; shift: ProductionShift };
  initialTodayDate: string;
  initialNowWibLocal: string;
  locations: CachedLocationRow[];
  categories: CachedInvCategoryRow[];
  products: CachedInvProductRow[];
  initialForecastInputs: ForecastInputs;
  initialKitchenConfig: KitchenOrderConfig;
  initialForecastError: string | null;
  initialHistoryRows: ProductionHistoryRow[];
  initialHistoryError: string | null;
  initialOpenRestockRequests: OpenRestockRequestItem[];
  initialActuals: PlanVsActualActuals;
  initialWasteReport: WasteValuationReport | null;
  initialWasteError: string | null;
  initialQuickWinsReport: QuickWinsAnalyticsReport | null;
  masterError: string | null;
}) {
  const [tab, setTab] = useState<ProductionTabKey>(initialTab);
  const [prefillDraft, setPrefillDraft] = useState<{
    key: number;
    items: Array<{ product_id: string; quantity: number }>;
  } | null>(null);

  // Forecast & plan state (lifted so Analitik tab reflects live edits)
  const [targetDate, setTargetDate] = useState(initialSession.date);
  const [shift, setShift] = useState<ProductionShift>(initialSession.shift);
  const [lookbackDays, setLookbackDays] = useState(56);
  const [bufferPct, setBufferPct] = useState(15);
  const [holidayBoosterPct, setHolidayBoosterPct] = useState(10);
  const [subtractCpStock, setSubtractCpStock] = useState(true);
  const [roundToLoyang, setRoundToLoyang] = useState(true);
  const [adjustForStockouts, setAdjustForStockouts] = useState(true);
  const [manualOverrides, setManualOverrides] = useState<Record<string, number>>(
    {},
  );
  const [productionOverrides, setProductionOverrides] = useState<
    Record<string, number>
  >({});

  const [forecastInputs, setForecastInputs] = useState<ForecastInputs>(
    initialForecastInputs,
  );
  const [kitchenConfig, setKitchenConfig] =
    useState<KitchenOrderConfig>(initialKitchenConfig);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState<string | null>(
    initialForecastError,
  );

  // Restock requests state
  const [openRestockRequests, setOpenRestockRequests] = useState<
    OpenRestockRequestItem[]
  >(initialOpenRestockRequests);

  // Analytics state
  const [actuals, setActuals] = useState<PlanVsActualActuals>(initialActuals);
  const [actualsLoading, setActualsLoading] = useState(false);
  const [wasteReport, setWasteReport] = useState<WasteValuationReport | null>(
    initialWasteReport,
  );
  const [quickWinsReport, setQuickWinsReport] =
    useState<QuickWinsAnalyticsReport | null>(initialQuickWinsReport);
  const [wasteLoading, setWasteLoading] = useState(false);
  const [wasteError, setWasteError] = useState<string | null>(initialWasteError);

  // History state
  const [historyDate, setHistoryDate] = useState(initialTodayDate);
  const [historyLocation, setHistoryLocation] = useState(
    isAdmin ? "all" : (myOutletId ?? "all"),
  );
  const [historyRows, setHistoryRows] =
    useState<ProductionHistoryRow[]>(initialHistoryRows);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(
    initialHistoryError,
  );

  const centralKitchens = useMemo(
    () =>
      locations.filter(
        (l) =>
          l.location_type === "central_kitchen" &&
          (isAdmin || !myOutletId || l.id === myOutletId),
      ),
    [locations, isAdmin, myOutletId],
  );
  const outlets = useMemo(
    () => locations.filter((l) => l.location_type === "outlet"),
    [locations],
  );
  const centralKitchenIds = useMemo(
    () =>
      locations
        .filter((l) => l.location_type === "central_kitchen")
        .map((l) => l.id),
    [locations],
  );
  const entryLocations = useMemo(
    () =>
      isAdmin ? locations : locations.filter((l) => l.id === myOutletId),
    [locations, isAdmin, myOutletId],
  );
  const nonPerishableProducts = useMemo(
    () => products.filter((p) => !p.is_perishable),
    [products],
  );

  const planState = useMemo(() => {
    const categoryById = new Map(categories.map((c) => [c.id, c]));
    const normalizedProducts: ForecastProduct[] = products.map((p) => {
      const cat = p.category_id ? categoryById.get(p.category_id) : undefined;
      return {
        id: p.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        category_id: p.category_id,
        is_perishable: p.is_perishable,
        category: cat
          ? {
              id: cat.id,
              code: cat.code,
              name: cat.name,
              icon: cat.icon,
              color: cat.color,
            }
          : null,
      };
    });
    const planCategories = filterProductionPlanCategories(categories);
    const planProducts = filterProductionPlanProducts(
      normalizedProducts,
      categories,
    );
    const basePlan = computeProductionPlan({
      targetDate,
      shift,
      outlets,
      centralKitchenIds,
      products: planProducts,
      inputs: forecastInputs,
      bufferPct,
      holidayBoosterPct,
      morningSharePct: kitchenConfig.morningSharePct,
      subtractCpStock,
      adjustForStockouts,
      manualOverrides,
    });
    const roundedMap = roundToLoyang
      ? roundPlanQuantitiesForKitchen(
          basePlan.rows.map((r) => ({
            id: r.product.id,
            sku: r.product.sku,
            rawQty: r.recommendedProductionQty,
          })),
          kitchenConfig,
        )
      : null;
    const rowsWithFinal: PlanRowWithFinal[] = basePlan.rows.map((row) => {
      const autoQty = roundedMap
        ? (roundedMap.get(row.product.id) ?? 0)
        : row.recommendedProductionQty;
      const overrideVal = productionOverrides[row.product.id];
      const hasOverride =
        typeof overrideVal === "number" &&
        Number.isFinite(overrideVal) &&
        overrideVal >= 0;
      const finalProductionQty = hasOverride
        ? Math.floor(overrideVal)
        : autoQty;
      return {
        ...row,
        autoQty,
        finalProductionQty,
        hasOverride,
      };
    });
    const finalQtyByProductId: Record<string, number> = {};
    for (const row of rowsWithFinal) {
      finalQtyByProductId[row.product.id] = row.finalProductionQty;
    }
    return {
      planCategories,
      planProducts,
      basePlan,
      rowsWithFinal,
      finalQtyByProductId,
    };
  }, [
    categories,
    products,
    targetDate,
    shift,
    outlets,
    centralKitchenIds,
    forecastInputs,
    bufferPct,
    holidayBoosterPct,
    kitchenConfig,
    subtractCpStock,
    adjustForStockouts,
    manualOverrides,
    roundToLoyang,
    productionOverrides,
  ]);

  const fetchForecast = useCallback(
    async (next: {
      targetDate: string;
      shift: ProductionShift;
      lookbackDays: number;
    }) => {
      setForecastLoading(true);
      setForecastError(null);
      const res = await loadProductionForecastAction(next);
      setForecastLoading(false);
      setForecastInputs(res.inputs);
      setKitchenConfig(res.kitchenConfig);
      if (res.error) setForecastError(res.error);
    },
    [],
  );

  const fetchRestockRequests = useCallback(async () => {
    const res = await loadOpenRestockRequestsAction();
    if (!res.error) setOpenRestockRequests(res.requests);
  }, []);

  const fetchActuals = useCallback(async (date: string) => {
    setActualsLoading(true);
    const res = await loadProductionPlanVsActualAction(date);
    setActualsLoading(false);
    setActuals(res.actuals);
    if (res.error) toast(res.error, "error");
  }, []);

  const fetchWaste = useCallback(
    async (fromDate: string, toDate: string, locationId: string) => {
      if (!isAdmin) return;
      setWasteLoading(true);
      setWasteError(null);
      const [res, qwRes] = await Promise.all([
        loadWasteValuationAction(fromDate, toDate, locationId),
        loadQuickWinsAnalyticsAction(fromDate, toDate, locationId),
      ]);
      setWasteLoading(false);
      if (res.error) {
        setWasteError(res.error);
        return;
      }
      setWasteReport(res.report);
      if (!qwRes.error) {
        setQuickWinsReport(qwRes.report);
      }
    },
    [isAdmin],
  );

  const fetchHistory = useCallback(async (date: string, locationId: string) => {
    setHistoryLoading(true);
    setHistoryError(null);
    const res = await loadProductionHistoryAction({ date, locationId });
    setHistoryLoading(false);
    setHistoryRows(res.rows);
    if (res.error) setHistoryError(res.error);
  }, []);

  function handleChangeSession(next: {
    targetDate: string;
    shift: ProductionShift;
    lookbackDays: number;
  }) {
    setTargetDate(next.targetDate);
    setShift(next.shift);
    setLookbackDays(next.lookbackDays);
    void fetchForecast(next);
    if (next.targetDate !== actuals.date) {
      void fetchActuals(next.targetDate);
    }
  }

  function handleChangeHistoryDate(nextDate: string) {
    setHistoryDate(nextDate);
    void fetchHistory(nextDate, historyLocation);
  }

  function handleChangeHistoryLocation(nextLoc: string) {
    setHistoryLocation(nextLoc);
    void fetchHistory(historyDate, nextLoc);
  }

  function handleRefreshAll() {
    void fetchForecast({ targetDate, shift, lookbackDays });
    void fetchHistory(historyDate, historyLocation);
    void fetchRestockRequests();
    void fetchActuals(targetDate);
  }

  if (masterError) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Produksi &amp; Planner
        </h1>
        <ErrorState title="Gagal memuat data master stok" message={masterError} />
      </div>
    );
  }

  if (centralKitchens.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Produksi &amp; Planner
        </h1>
        <EmptyState
          icon={Factory}
          title="Lokasi Central Kitchen belum tersedia"
          description="Tambahkan atau aktifkan lokasi bertipe Central Kitchen (mis. PRO - Produksi) di Master Outlet untuk mencatat produksi."
          action={
            <Link href="/masters/outlets" className="btn-primary">
              Buka Master Outlet
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Produksi &amp; Planner
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Rencanakan order dapur, catat batch produksi Central Kitchen, dan
            kelola riwayat.
          </p>
        </div>
        <RefreshButton onRefresh={handleRefreshAll} />
      </div>

      <div className="overflow-x-auto pb-1 no-scrollbar">
        <div
          role="tablist"
          aria-label="Navigasi halaman produksi"
          className="inline-flex min-w-max rounded-xl p-1"
          style={{
            backgroundColor: "var(--card)",
            border: "1px solid var(--border)",
          }}
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                  active
                    ? "bg-brand text-white"
                    : "text-slate-600 hover:bg-[var(--hover)] dark:text-slate-300",
                )}
                onClick={() => setTab(t.key)}
              >
                <Icon size={15} aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === "rencana" && (
        <ProductionPlanTab
          isAdmin={isAdmin}
          centralKitchenId={centralKitchens[0]?.id ?? ""}
          locations={locations}
          planCategories={planState.planCategories}
          planProducts={planState.planProducts}
          basePlan={planState.basePlan}
          rowsWithFinal={planState.rowsWithFinal}
          finalQtyByProductId={planState.finalQtyByProductId}
          targetDate={targetDate}
          shift={shift}
          lookbackDays={lookbackDays}
          bufferPct={bufferPct}
          onChangeBufferPct={setBufferPct}
          holidayBoosterPct={holidayBoosterPct}
          onChangeHolidayBoosterPct={setHolidayBoosterPct}
          subtractCpStock={subtractCpStock}
          onChangeSubtractCpStock={setSubtractCpStock}
          roundToLoyang={roundToLoyang}
          onChangeRoundToLoyang={setRoundToLoyang}
          adjustForStockouts={adjustForStockouts}
          onChangeAdjustForStockouts={setAdjustForStockouts}
          manualOverrides={manualOverrides}
          onChangeManualOverrides={setManualOverrides}
          productionOverrides={productionOverrides}
          onChangeProductionOverrides={setProductionOverrides}
          openRestockRequests={openRestockRequests}
          onRestockRequestsChanged={() => void fetchRestockRequests()}
          inputs={forecastInputs}
          kitchenConfig={kitchenConfig}
          loading={forecastLoading}
          error={forecastError}
          onChangeSession={handleChangeSession}
          onReload={() => {
            void fetchForecast({ targetDate, shift, lookbackDays });
            void fetchRestockRequests();
          }}
          onConfigSaved={(cfg) => setKitchenConfig(cfg)}
          onApplyToProduction={(items) => {
            setPrefillDraft((prev) => ({
              key: (prev?.key ?? 0) + 1,
              items,
            }));
            setTab("produksi");
            toast(
              `${items.length} varian dimuat ke form Catat Produksi.`,
              "success",
            );
          }}
        />
      )}

      {tab === "produksi" && (
        <ProductionFormTab
          key={prefillDraft?.key ?? 0}
          centralKitchens={centralKitchens}
          products={products}
          initialNowWibLocal={initialNowWibLocal}
          prefillItems={prefillDraft?.items}
          onClearPrefill={() => setPrefillDraft(null)}
          onSuccess={() => {
            setPrefillDraft(null);
            void fetchForecast({ targetDate, shift, lookbackDays });
            void fetchHistory(historyDate, historyLocation);
            void fetchActuals(targetDate);
          }}
        />
      )}

      {tab === "stok-masuk" && (
        <StockEntryFormTab
          locations={entryLocations}
          nonPerishableProducts={nonPerishableProducts}
          defaultLocationId={centralKitchens[0]?.id ?? ""}
          initialNowWibLocal={initialNowWibLocal}
          onSuccess={() => {
            void fetchForecast({ targetDate, shift, lookbackDays });
            void fetchHistory(historyDate, historyLocation);
            void fetchActuals(targetDate);
          }}
        />
      )}

      {tab === "riwayat" && (
        <ProductionHistoryTab
          isAdmin={isAdmin}
          locations={entryLocations}
          todayDate={initialTodayDate}
          rows={historyRows}
          date={historyDate}
          locationFilter={historyLocation}
          loading={historyLoading}
          error={historyError}
          onChangeDate={handleChangeHistoryDate}
          onChangeLocation={handleChangeHistoryLocation}
          onReload={() => void fetchHistory(historyDate, historyLocation)}
        />
      )}

      {tab === "analitik" && (
        <ProductionAnalyticsTab
          isAdmin={isAdmin}
          locations={locations}
          planRows={planState.basePlan.rows}
          finalQtyByProductId={planState.finalQtyByProductId}
          actuals={actuals}
          actualsLoading={actualsLoading}
          onReloadActuals={() => void fetchActuals(targetDate)}
          wasteReport={wasteReport}
          quickWinsReport={quickWinsReport}
          wasteLoading={wasteLoading}
          wasteError={wasteError}
          onLoadWaste={(fromDate, toDate, locationId) =>
            void fetchWaste(fromDate, toDate, locationId)
          }
        />
      )}

      <BackToTop />
    </div>
  );
}
