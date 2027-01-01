import { requireAdmin } from "@/lib/auth";
import {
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
  loadProductionForecastAction,
  loadProductionHistoryAction,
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
    raw === "riwayat"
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
  await requireAdmin();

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
      locationId: "all",
    }),
  ]);

  const masterError =
    locationsRes.error?.message ??
    categoriesRes.error?.message ??
    productsRes.error?.message ??
    null;

  return (
    <ProductionClient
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
      masterError={masterError}
    />
  );
}
