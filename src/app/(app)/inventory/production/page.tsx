import { requireProductionAccess } from "@/lib/auth";
import { requireInventoryPageAccess } from "@/lib/inventoryAccess";
import {
  daysAgoWIBKey,
  firstParam,
  isoToWIBLocalInput,
  todayWIBKey,
} from "@/lib/date";
import {
  getCachedActiveInventoryLocations,
  getCachedInvCategories,
  getCachedInvProducts,
} from "@/lib/mastersCache";
import {
  loadOpenRestockRequestsAction,
  loadProductionForecastAction,
  loadProductionHistoryAction,
  loadProductionPlanVsActualAction,
  loadQuickWinsAnalyticsAction,
  loadWasteValuationAction,
} from "./actions";
import { getDefaultProductionSession } from "./productionForecast";
import { ProductionClient, type ProductionTabKey } from "./ProductionClient";

export const dynamic = "force-dynamic";

function getRequestNow(): Date {
  return new Date();
}

function resolveInitialTab(raw: string): ProductionTabKey {
  if (
    raw === "rencana" ||
    raw === "produksi" ||
    raw === "stok-masuk" ||
    raw === "riwayat" ||
    raw === "analitik"
  ) {
    return raw;
  }
  return "rencana";
}

export default async function InventoryProductionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireProductionAccess();
  await requireInventoryPageAccess(profile);
  const isAdmin = profile.role === "super_admin";

  const resolvedParams = await searchParams;
  const initialTab = resolveInitialTab(firstParam(resolvedParams.tab));

  const now = getRequestNow();
  const initialSession = getDefaultProductionSession(now);
  const initialTodayDate = todayWIBKey();
  const initialNowWibLocal = isoToWIBLocalInput(now.toISOString());

  const [
    locationsRes,
    categoriesRes,
    productsRes,
    forecastRes,
    historyRes,
    restockRes,
    actualsRes,
    wasteRes,
    quickWinsRes,
  ] = await Promise.all([
    getCachedActiveInventoryLocations(),
    getCachedInvCategories(),
    getCachedInvProducts(),
    loadProductionForecastAction({
      targetDate: initialSession.date,
      shift: initialSession.shift,
      lookbackDays: 56,
    }),
    loadProductionHistoryAction({
      date: initialTodayDate,
      locationId: isAdmin ? "all" : (profile.outlet_id ?? "all"),
    }),
    loadOpenRestockRequestsAction(),
    loadProductionPlanVsActualAction(initialSession.date),
    isAdmin
      ? loadWasteValuationAction(daysAgoWIBKey(6), initialTodayDate, "")
      : Promise.resolve({ report: null, error: undefined }),
    isAdmin
      ? loadQuickWinsAnalyticsAction(daysAgoWIBKey(6), initialTodayDate, "")
      : Promise.resolve({ report: null, error: undefined }),
  ]);

  const masterError =
    locationsRes.error?.message ??
    categoriesRes.error?.message ??
    productsRes.error?.message ??
    null;

  return (
    <ProductionClient
      isAdmin={isAdmin}
      myOutletId={profile.outlet_id}
      initialTab={initialTab}
      initialSession={initialSession}
      initialTodayDate={initialTodayDate}
      initialNowWibLocal={initialNowWibLocal}
      locations={locationsRes.data}
      categories={categoriesRes.data.filter((c) => c.is_active)}
      products={productsRes.data.filter((p) => p.is_active)}
      initialForecastInputs={forecastRes.inputs}
      initialKitchenConfig={forecastRes.kitchenConfig}
      initialForecastError={forecastRes.error ?? null}
      initialHistoryRows={historyRes.rows}
      initialHistoryError={historyRes.error ?? null}
      initialOpenRestockRequests={restockRes.requests}
      initialActuals={actualsRes.actuals}
      initialWasteReport={wasteRes.report}
      initialWasteError={wasteRes.error ?? null}
      initialQuickWinsReport={quickWinsRes.report}
      masterError={masterError}
    />
  );
}
