import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isCentralKitchenProfile, requireProfile } from "@/lib/auth";
import { isInventoryEnabledForProfile } from "@/lib/inventoryAccess";
import {
  getCachedActiveInventoryLocations,
  getCachedInvProducts,
  getCachedMerchantOptions,
  getCachedOutletsForProfile,
  getCachedPublicProducts,
} from "@/lib/mastersCache";
import {
  computeExpiringBatchAlerts,
  computeLowStockAlerts,
  type DashboardInventoryAlertSummary,
} from "@/app/(app)/inventory/inventoryData";
import { DashboardClient } from "./DashboardClient";
import {
  summarizeTransferProofs,
  type TransferStatus,
  type TransferSummaryStats,
} from "@/app/(app)/transfers/transferData";
import {
  attachDashboardInsights,
  buildDashboardData,
  buildDayOfWeek,
  type AdCostRow,
  type DashboardData,
  type Merchant,
  type Option,
  type SummaryRow,
  type Variant,
} from "./dashboardData";
import {
  todayWIBKey,
  daysAgoWIBKey,
  wibStartOfDay,
  wibEndOfDay,
  firstParam,
  isValidDateKey,
  previousPeriodForRange,
  yoyPeriodForRange,
} from "@/lib/date";
import { uuidParam } from "@/lib/utils";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 1000;

type SP = {
  from?: string | string[];
  to?: string | string[];
  outlet?: string | string[];
  merchant?: string | string[];
  variant?: string | string[];
  dash_from?: string | string[];
  dash_to?: string | string[];
  dash_outlet?: string | string[];
  dash_merchant?: string | string[];
  dash_variant?: string | string[];
  comp_mode?: string | string[];
  comp_from?: string | string[];
  comp_to?: string | string[];
  dash_comp_mode?: string | string[];
  dash_comp_from?: string | string[];
  dash_comp_to?: string | string[];
};

type QueryError = { message?: string } | null;
type QueryPage<T> = PromiseLike<{ data: T[] | null; error: QueryError }>;
type LoadResult<T> = { rows: T[]; error: string | null };
type DashboardRpcResult = {
  data: DashboardData | null;
  hasDayOfWeek: boolean;
  error: string | null;
};

function asQueryPage<T>(query: unknown): QueryPage<T> {
  return query as QueryPage<T>;
}

function emptyLoadResult<T>(): LoadResult<T> {
  return { rows: [], error: null };
}

function nullableUuid(value: string) {
  return value || null;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const profile = await requireProfile();
  const inventoryEnabled = await isInventoryEnabledForProfile(profile);
  if (isCentralKitchenProfile(profile)) {
    redirect(inventoryEnabled ? "/inventory" : "/feature-locked");
  }
  const supabase = await createClient();
  const params = await searchParams;

  const defaultFrom = daysAgoWIBKey(6);
  const defaultTo = todayWIBKey();
  const rawFrom = firstParam(params.from) || firstParam(params.dash_from);
  const rawTo = firstParam(params.to) || firstParam(params.dash_to);
  let fromStr = isValidDateKey(rawFrom) ? rawFrom : defaultFrom;
  let toStr = isValidDateKey(rawTo) ? rawTo : defaultTo;
  let rangeWasReversed = false;
  // Auto-correct kalau user balikin range
  if (fromStr > toStr) {
    [fromStr, toStr] = [toStr, fromStr];
    rangeWasReversed = true;
  }

  const outlet =
    profile.role === "super_admin"
      ? uuidParam(firstParam(params.outlet) || firstParam(params.dash_outlet))
      : "";
  const merchant = uuidParam(
    firstParam(params.merchant) || firstParam(params.dash_merchant),
  );
  const variant = uuidParam(
    firstParam(params.variant) || firstParam(params.dash_variant),
  );
  const compMode =
    firstParam(params.comp_mode) ||
    firstParam(params.dash_comp_mode) ||
    "auto";
  const rawCompFrom =
    firstParam(params.comp_from) || firstParam(params.dash_comp_from);
  const rawCompTo =
    firstParam(params.comp_to) || firstParam(params.dash_comp_to);

  let compFromStr = isValidDateKey(rawCompFrom) ? rawCompFrom : "";
  let compToStr = isValidDateKey(rawCompTo) ? rawCompTo : "";

  let previousRange: { from: string; to: string };
  if (compMode === "yoy") {
    previousRange = yoyPeriodForRange(fromStr, toStr);
  } else if (compMode === "custom") {
    if (compFromStr && compToStr) {
      if (compFromStr > compToStr) {
        [compFromStr, compToStr] = [compToStr, compFromStr];
      }
      previousRange = { from: compFromStr, to: compToStr };
    } else {
      previousRange = previousPeriodForRange(fromStr, toStr);
    }
  } else if (compMode === "none") {
    previousRange = { from: "1970-01-01", to: "1970-01-01" };
  } else {
    // default: "auto"
    previousRange = previousPeriodForRange(fromStr, toStr);
  }

  const outletsQuery = getCachedOutletsForProfile(profile);

  function formatLoadError(label: string, error: QueryError) {
    return error?.message ? `${label}: ${error.message}` : null;
  }

  async function fetchAll<T>(
    label: string,
    buildPage: (offset: number) => QueryPage<T>,
  ): Promise<LoadResult<T>> {
    const rows: T[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await buildPage(offset);
      if (error) return { rows, error: formatLoadError(label, error) };
      const pageRows = data ?? [];
      rows.push(...pageRows);
      if (pageRows.length < PAGE_SIZE) break;
    }
    return { rows, error: null };
  }

  async function fetchDashboardRpc(): Promise<DashboardRpcResult> {
    const { data, error } = await (supabase as any).rpc(
      "get_dashboard_summary",
      {
        p_from: fromStr,
        p_to: toStr,
        p_previous_from: previousRange.from,
        p_previous_to: previousRange.to,
        p_outlet: nullableUuid(outlet),
        p_merchant: nullableUuid(merchant),
        p_variant: nullableUuid(variant),
      },
    );
    if (error || !data) {
      return {
        data: null,
        hasDayOfWeek: false,
        error: formatLoadError("RPC dashboard", error),
      };
    }
    const raw = data as DashboardData & { dayOfWeek?: unknown };
    const hasDayOfWeek = Array.isArray(raw.dayOfWeek) && raw.dayOfWeek.length === 7;
    return {
      data: attachDashboardInsights(raw),
      hasDayOfWeek,
      error: null,
    };
  }

  function buildTransactionsQuery(
    from: string,
    to: string,
    offset: number,
  ): QueryPage<SummaryRow> {
    let query = supabase
      .from("transactions")
      .select(
        "id, order_id, order_number, transaction_date, qty, initial_price, deduction_fee, net_profit, outlet_id, food_merchant_id, product_variant_id, outlets(name), food_merchants(name,color), product_variants(name)",
      )
      .gte("transaction_date", wibStartOfDay(from))
      .lte("transaction_date", wibEndOfDay(to))
      .order("transaction_date", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (profile.role === "kasir") {
      query = profile.outlet_id
        ? query.eq("outlet_id", profile.outlet_id)
        : query.is("outlet_id", null);
    }
    if (outlet) query = query.eq("outlet_id", outlet);
    if (merchant) query = query.eq("food_merchant_id", merchant);
    if (variant) query = query.eq("product_variant_id", variant);
    return asQueryPage<SummaryRow>(query);
  }

  function buildAdCostsQuery(
    from: string,
    to: string,
    offset: number,
  ): QueryPage<AdCostRow> {
    let query = supabase
      .from("daily_ad_costs")
      .select(
        "id,cost_date,outlet_id,food_merchant_id,amount,outlets(name),food_merchants(name,color)",
      )
      .gte("cost_date", from)
      .lte("cost_date", to)
      .order("cost_date", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (profile.role === "kasir") {
      query = profile.outlet_id
        ? query.eq("outlet_id", profile.outlet_id)
        : query.is("outlet_id", null);
    }
    if (outlet) query = query.eq("outlet_id", outlet);
    if (merchant) query = query.eq("food_merchant_id", merchant);
    return asQueryPage<AdCostRow>(query);
  }

  async function fetchTransferSummary(): Promise<TransferSummaryStats | null> {
    try {
      let query = supabase
        .from("transfer_proofs")
        .select("transfer_amount, order_amount, shipping_fee, actual_shipping_fee, status")
        .gte("transfer_date", fromStr)
        .lte("transfer_date", toStr)
        .limit(5000);

      if (profile.role === "kasir") {
        query = profile.outlet_id
          ? query.eq("outlet_id", profile.outlet_id)
          : query.is("outlet_id", null);
      }
      if (outlet) query = query.eq("outlet_id", outlet);

      const { data, error } = await query;
      if (error || !data) return null;
      return summarizeTransferProofs(
        data as Array<{
          transfer_amount: number;
          order_amount: number;
          shipping_fee: number;
          actual_shipping_fee: number | null;
          status: TransferStatus;
        }>,
      );
    } catch {
      return null;
    }
  }

  async function fetchInventoryAlertSummary(): Promise<DashboardInventoryAlertSummary | null> {
    try {
      const scopedOutletId =
        profile.role === "kasir" ? profile.outlet_id : outlet || null;

      let batchesQuery = supabase
        .from("inv_stock_batches")
        .select("id, product_id, location_id, remaining_qty, expires_at")
        .gt("remaining_qty", 0)
        .not("expires_at", "is", null)
        .limit(500);
      let stockViewQuery = supabase
        .from("v_inv_stock_per_location")
        .select("product_id, location_id, total_qty")
        .gt("min_stock", 0)
        .limit(5000);
      let transferQuery = supabase
        .from("inv_transfers")
        .select("id", { count: "exact", head: true })
        .in("status", ["pending", "in_transit"]);

      if (scopedOutletId) {
        batchesQuery = batchesQuery.eq("location_id", scopedOutletId);
        stockViewQuery = stockViewQuery.eq("location_id", scopedOutletId);
        transferQuery = transferQuery.eq("to_location_id", scopedOutletId);
      } else if (profile.role === "kasir") {
        return null;
      }

      const [invLocationsRes, invProductsRes, batchesRes, stockViewRes, transferRes] =
        await Promise.all([
          getCachedActiveInventoryLocations(),
          getCachedInvProducts(),
          batchesQuery,
          stockViewQuery,
          transferQuery,
        ]);

      if (batchesRes.error || stockViewRes.error) return null;

      const activeProducts = invProductsRes.data.filter((p) => p.is_active);
      const productsById = new Map(activeProducts.map((p) => [p.id, p]));
      const locationsById = new Map(invLocationsRes.data.map((l) => [l.id, l]));

      const expiringAlerts = computeExpiringBatchAlerts(
        ((batchesRes.data ?? []) as Array<Record<string, unknown>>).map((b) => ({
          id: String(b.id),
          product_id: String(b.product_id),
          location_id: String(b.location_id),
          remaining_qty: Number(b.remaining_qty ?? 0),
          expires_at: b.expires_at ? String(b.expires_at) : null,
        })),
        productsById,
        locationsById,
      );

      const targetLocations = scopedOutletId
        ? invLocationsRes.data.filter((l) => l.id === scopedOutletId)
        : invLocationsRes.data.filter((l) => l.location_type === "outlet");

      const lowStockAlerts = computeLowStockAlerts(
        ((stockViewRes.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
          product_id: String(r.product_id),
          location_id: String(r.location_id),
          total_qty: Number(r.total_qty ?? 0),
        })),
        activeProducts,
        targetLocations,
      );

      const expiredCount = expiringAlerts.filter((a) => a.hoursLeft <= 0).length;
      const expiringCount = expiringAlerts.length - expiredCount;

      return {
        expiredCount,
        expiringCount,
        lowStockCount: lowStockAlerts.length,
        pendingTransfersCount: transferRes.count ?? 0,
      };
    } catch {
      return null;
    }
  }

  const [
    outletsResult,
    merchantsResult,
    variantsResult,
    rpcResult,
    transferSummary,
    inventoryAlerts,
  ] = await Promise.all([
    outletsQuery,
    getCachedMerchantOptions(),
    getCachedPublicProducts(),
    fetchDashboardRpc(),
    fetchTransferSummary(),
    inventoryEnabled ? fetchInventoryAlertSummary() : Promise.resolve(null),
  ]);

  let dashboardData = rpcResult.data;
  let dashboardSource = "rpc";
  let rowsResult = emptyLoadResult<SummaryRow>();
  let adCostsResult = emptyLoadResult<AdCostRow>();
  let previousRowsResult = emptyLoadResult<SummaryRow>();
  let previousAdCostsResult = emptyLoadResult<AdCostRow>();

  if (!dashboardData) {
    dashboardSource = "fallback";
    if (rpcResult.error) {
      console.warn(
        `Dashboard RPC failed; falling back to row fetch: ${rpcResult.error}`,
      );
    }
    [rowsResult, previousRowsResult, adCostsResult, previousAdCostsResult] =
      await Promise.all([
        fetchAll("Transaksi periode ini", (offset) =>
          buildTransactionsQuery(fromStr, toStr, offset),
        ),
        fetchAll("Transaksi periode sebelumnya", (offset) =>
          buildTransactionsQuery(previousRange.from, previousRange.to, offset),
        ),
        variant
          ? Promise.resolve(emptyLoadResult<AdCostRow>())
          : fetchAll("Biaya iklan periode ini", (offset) =>
              buildAdCostsQuery(fromStr, toStr, offset),
            ),
        variant
          ? Promise.resolve(emptyLoadResult<AdCostRow>())
          : fetchAll("Biaya iklan periode sebelumnya", (offset) =>
              buildAdCostsQuery(previousRange.from, previousRange.to, offset),
            ),
      ]);

    dashboardData = buildDashboardData({
      rows: rowsResult.rows,
      previousRows: previousRowsResult.rows,
      adCosts: adCostsResult.rows,
      previousAdCosts: previousAdCostsResult.rows,
    });
  } else if (!rpcResult.hasDayOfWeek) {
    // Fallback sementara bila migration 022 belum dijalankan di Supabase.
    [rowsResult, adCostsResult] = await Promise.all([
      fetchAll("Transaksi periode ini", (offset) =>
        buildTransactionsQuery(fromStr, toStr, offset),
      ),
      variant
        ? Promise.resolve(emptyLoadResult<AdCostRow>())
        : fetchAll("Biaya iklan periode ini", (offset) =>
            buildAdCostsQuery(fromStr, toStr, offset),
          ),
    ]);

    if (rowsResult.rows.length) {
      dashboardData = {
        ...dashboardData,
        dayOfWeek: buildDayOfWeek(rowsResult.rows, adCostsResult.rows),
      };
    }
  }

  console.info(`Dashboard data source: ${dashboardSource}`);

  const loadErrors = [
    formatLoadError("Outlet", outletsResult.error),
    formatLoadError("Merchant", merchantsResult.error),
    formatLoadError("Varian produk", variantsResult.error),
    rowsResult.error,
    previousRowsResult.error,
    adCostsResult.error,
    previousAdCostsResult.error,
  ].filter((error): error is string => Boolean(error));

  return (
    <DashboardClient
      role={profile.role}
      outlets={(outletsResult.data ?? []) as Option[]}
      merchants={(merchantsResult.data ?? []) as Merchant[]}
      variants={(variantsResult.data ?? []) as Variant[]}
      dashboardData={dashboardData}
      previousRange={previousRange}
      transferSummary={transferSummary}
      inventoryAlerts={inventoryAlerts}
      filter={{
        from: fromStr,
        to: toStr,
        outlet,
        merchant,
        variant,
        rangeWasReversed,
        compMode,
        compFrom: compFromStr,
        compTo: compToStr,
      }}
      loadErrors={loadErrors}
    />
  );
}
