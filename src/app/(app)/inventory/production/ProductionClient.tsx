"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { Factory, History, PackagePlus, TrendingUp } from "lucide-react";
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
  loadProductionForecastAction,
  loadProductionHistoryAction,
  type ProductionHistoryRow,
} from "./actions";
import type { KitchenOrderConfig } from "./kitchenOrder";
import type { ForecastInputs, ProductionShift } from "./productionForecast";
import { ProductionFormTab } from "./ProductionFormTab";
import { ProductionHistoryTab } from "./ProductionHistoryTab";
import { ProductionPlanTab } from "./ProductionPlanTab";
import { StockEntryFormTab } from "./StockEntryFormTab";

export type ProductionTabKey =
  | "rencana"
  | "produksi"
  | "stok-masuk"
  | "riwayat";

const TABS: Array<{
  key: ProductionTabKey;
  label: string;
  icon: typeof TrendingUp;
}> = [
  { key: "rencana", label: "Rencana Produksi", icon: TrendingUp },
  { key: "produksi", label: "Catat Produksi", icon: Factory },
  { key: "stok-masuk", label: "Stok Masuk", icon: PackagePlus },
  { key: "riwayat", label: "Riwayat Produksi", icon: History },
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
  masterError: string | null;
}) {
  const [tab, setTab] = useState<ProductionTabKey>(initialTab);
  const [prefillDraft, setPrefillDraft] = useState<{
    key: number;
    items: Array<{ product_id: string; quantity: number }>;
  } | null>(null);

  // Forecast state
  const [targetDate, setTargetDate] = useState(initialSession.date);
  const [shift, setShift] = useState<ProductionShift>(initialSession.shift);
  const [lookbackDays, setLookbackDays] = useState(56);
  const [forecastInputs, setForecastInputs] = useState<ForecastInputs>(
    initialForecastInputs,
  );
  const [kitchenConfig, setKitchenConfig] =
    useState<KitchenOrderConfig>(initialKitchenConfig);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState<string | null>(
    initialForecastError,
  );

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
  const entryLocations = useMemo(
    () =>
      isAdmin
        ? locations
        : locations.filter((l) => l.id === myOutletId),
    [locations, isAdmin, myOutletId],
  );
  const nonPerishableProducts = useMemo(
    () => products.filter((p) => !p.is_perishable),
    [products],
  );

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
          categories={categories}
          products={products}
          targetDate={targetDate}
          shift={shift}
          lookbackDays={lookbackDays}
          inputs={forecastInputs}
          kitchenConfig={kitchenConfig}
          loading={forecastLoading}
          error={forecastError}
          onChangeSession={handleChangeSession}
          onReload={() => void fetchForecast({ targetDate, shift, lookbackDays })}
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

      <BackToTop />
    </div>
  );
}
