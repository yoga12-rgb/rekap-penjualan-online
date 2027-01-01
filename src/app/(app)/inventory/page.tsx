import { isCentralKitchenProfile, requireProfile } from "@/lib/auth";
import { requireInventoryPageAccess } from "@/lib/inventoryAccess";
import { isoToWIBLocalInput, todayWIBKey } from "@/lib/date";
import {
  getCachedActiveInventoryLocations,
  getCachedInvCategories,
  getCachedInvProducts,
} from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import {
  InventoryDashboardClient,
  type DelayedTransferAlertItem,
  type OpenRestockRequestCardItem,
  type OpenStockoutCardItem,
  type TransferLossAlertItem,
} from "./InventoryDashboardClient";
import {
  computeExpiringBatchAlerts,
  computeLowStockAlerts,
  computeRebalancingSuggestions,
  type InvStockSummaryRow,
} from "./inventoryData";

export const dynamic = "force-dynamic";

function getRequestNowMs() {
  return Date.now();
}

export default async function InventoryDashboardPage() {
  const profile = await requireProfile();
  await requireInventoryPageAccess(profile);
  const isAdmin = profile.role === "super_admin";
  const isCentralKitchen = isCentralKitchenProfile(profile);
  const myOutletId = profile.outlet_id;
  const nowMs = getRequestNowMs();
  const todayDate = todayWIBKey();
  const threeHoursAgoIso = new Date(nowMs - 3 * 60 * 60 * 1000).toISOString();
  const sevenDaysAgoIso = new Date(
    nowMs - 7 * 24 * 60 * 60 * 1000,
  ).toISOString();
  const supabase = await createClient();

  let batchesQuery = supabase
    .from("inv_stock_batches")
    .select("id, product_id, location_id, remaining_qty, expires_at")
    .gt("remaining_qty", 0)
    .not("expires_at", "is", null)
    .order("expires_at", { ascending: true })
    .limit(500);
  if (!isAdmin && myOutletId) {
    batchesQuery = batchesQuery.eq("location_id", myOutletId);
  }

  let pendingTransfersQuery = supabase
    .from("inv_transfers")
    .select("id", { count: "exact", head: true })
    .in("status", ["pending", "in_transit"]);
  if (!isAdmin && myOutletId) {
    pendingTransfersQuery = pendingTransfersQuery.eq("to_location_id", myOutletId);
  }

  let delayedTransfersQuery = supabase
    .from("inv_transfers")
    .select(
      "id, code, from_location_id, to_location_id, courier_name, delivery_session, shipped_at",
    )
    .eq("status", "in_transit")
    .lt("shipped_at", threeHoursAgoIso)
    .order("shipped_at", { ascending: true })
    .limit(10);
  if (!isAdmin && myOutletId) {
    delayedTransfersQuery = delayedTransfersQuery.or(
      `from_location_id.eq.${myOutletId},to_location_id.eq.${myOutletId}`,
    );
  }

  const [
    locationsRes,
    categoriesRes,
    productsRes,
    stockRes,
    batchesRes,
    pendingTransfersRes,
    delayedTransfersRes,
    recentLossRes,
    variantsHppRes,
    openRestockRes,
    openStockoutsRes,
  ] = await Promise.all([
    getCachedActiveInventoryLocations(),
    getCachedInvCategories(),
    getCachedInvProducts(),
    supabase
      .from("v_inv_stock_per_location")
      .select("*")
      .order("sort_order")
      .order("product_name"),
    batchesQuery,
    !isAdmin && !myOutletId
      ? Promise.resolve({ count: 0, error: null })
      : pendingTransfersQuery,
    !isAdmin && !myOutletId
      ? Promise.resolve({ data: [], error: null })
      : delayedTransfersQuery,
    isAdmin
      ? supabase
          .from("inv_transfers")
          .select(
            "id, code, from_location_id, to_location_id, received_at, inv_transfer_items(product_id, quantity, received_qty)",
          )
          .eq("status", "received")
          .gte("received_at", sevenDaysAgoIso)
          .order("received_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [], error: null }),
    isAdmin
      ? supabase.from("product_variants").select("id, hpp")
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("inv_restock_requests")
      .select(
        "id, outlet_id, product_id, requested_qty, needed_date, needed_session, notes, status, created_at",
      )
      .eq("status", "open")
      .order("needed_date", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("inv_stockout_events")
      .select("id, location_id, product_id, stocked_out_at, source, notes")
      .is("restocked_at", null)
      .order("stocked_out_at", { ascending: false })
      .limit(50),
  ]);

  const stockRows = ((stockRes.data ?? []) as Array<Record<string, unknown>>).map(
    (r) => ({
      product_id: String(r.product_id),
      sku: String(r.sku),
      product_name: String(r.product_name),
      unit: String(r.unit),
      is_perishable: Boolean(r.is_perishable),
      location_id: String(r.location_id),
      location_code: r.location_code ? String(r.location_code) : null,
      location_name: String(r.location_name),
      location_type:
        r.location_type === "central_kitchen" ? "central_kitchen" : "outlet",
      total_qty: Number(r.total_qty ?? 0),
      active_batches: Number(r.active_batches ?? 0),
      nearest_expiry: r.nearest_expiry ? String(r.nearest_expiry) : null,
      oldest_produced_at: String(r.oldest_produced_at),
      category_id: r.category_id ? String(r.category_id) : null,
      category_name: r.category_name ? String(r.category_name) : null,
      category_color: r.category_color ? String(r.category_color) : null,
      min_stock: Number(r.min_stock ?? 0),
      expiry_warning_hours: Number(r.expiry_warning_hours ?? 24),
      expiry_discount_percent: Number(r.expiry_discount_percent ?? 0),
      sort_order: Number(r.sort_order ?? 0),
    }),
  ) as InvStockSummaryRow[];

  const activeProducts = productsRes.data.filter((p) => p.is_active);
  const productsById = new Map(activeProducts.map((p) => [p.id, p]));
  const allProductsById = new Map(productsRes.data.map((p) => [p.id, p]));
  const locationsById = new Map(locationsRes.data.map((l) => [l.id, l]));

  const locLabel = (id: string) => {
    const loc = locationsById.get(id);
    if (!loc) return "-";
    return loc.code ? `${loc.code} · ${loc.name}` : loc.name;
  };

  const normalizedBatches = (
    (batchesRes.data ?? []) as Array<Record<string, unknown>>
  ).map((b) => ({
    id: String(b.id),
    product_id: String(b.product_id),
    location_id: String(b.location_id),
    remaining_qty: Number(b.remaining_qty ?? 0),
    expires_at: b.expires_at ? String(b.expires_at) : null,
  }));

  const expiringAlerts = computeExpiringBatchAlerts(
    normalizedBatches,
    productsById,
    locationsById,
    nowMs,
  );

  const targetLocations = isAdmin
    ? locationsRes.data.filter((l) => l.location_type === "outlet")
    : myOutletId
      ? locationsRes.data.filter((l) => l.id === myOutletId)
      : [];

  const lowStockAlerts = computeLowStockAlerts(
    stockRows,
    activeProducts,
    targetLocations,
  );

  const delayedTransfers: DelayedTransferAlertItem[] = (
    (delayedTransfersRes.data ?? []) as Array<Record<string, unknown>>
  ).map((t) => ({
    id: String(t.id),
    code: String(t.code),
    fromLabel: locLabel(String(t.from_location_id)),
    toLabel: locLabel(String(t.to_location_id)),
    courierName: t.courier_name ? String(t.courier_name) : null,
    deliverySession:
      t.delivery_session === "morning" || t.delivery_session === "afternoon"
        ? t.delivery_session
        : null,
    shippedAt: String(t.shipped_at),
  }));

  const hppByVariantId = new Map<string, number>();
  for (const v of (variantsHppRes.data ?? []) as Array<Record<string, unknown>>) {
    hppByVariantId.set(String(v.id), Number(v.hpp ?? 0));
  }

  const recentLossAlerts: TransferLossAlertItem[] = [];
  if (isAdmin) {
    for (const tr of (recentLossRes.data ?? []) as Array<Record<string, unknown>>) {
      const items = Array.isArray(tr.inv_transfer_items)
        ? (tr.inv_transfer_items as Array<Record<string, unknown>>)
        : [];
      let totalLossQty = 0;
      let estLossValue = 0;
      for (const it of items) {
        if (it.received_qty === null || it.received_qty === undefined) continue;
        const sent = Number(it.quantity ?? 0);
        const rec = Number(it.received_qty);
        const diff = Math.max(0, sent - rec);
        if (diff <= 0) continue;
        totalLossQty += diff;
        const prod = allProductsById.get(String(it.product_id));
        const unitHpp = prod?.variant_id
          ? (hppByVariantId.get(prod.variant_id) ?? 0)
          : 0;
        estLossValue += diff * unitHpp;
      }
      if (totalLossQty > 0) {
        recentLossAlerts.push({
          transferId: String(tr.id),
          code: String(tr.code),
          fromLabel: locLabel(String(tr.from_location_id)),
          toLabel: locLabel(String(tr.to_location_id)),
          receivedAt: tr.received_at ? String(tr.received_at) : null,
          totalLossQty,
          estLossValue: Math.round(estLossValue),
        });
      }
    }
  }

  const openRestockRequests: OpenRestockRequestCardItem[] = (
    (openRestockRes.data ?? []) as Array<Record<string, unknown>>
  ).map((r) => {
    const prod = allProductsById.get(String(r.product_id));
    const outletId = String(r.outlet_id);
    return {
      id: String(r.id),
      outletId,
      outletLabel: locLabel(outletId),
      productId: String(r.product_id),
      sku: prod?.sku ?? "-",
      productName: prod?.name ?? "Produk",
      unit: prod?.unit ?? "pcs",
      requestedQty: Number(r.requested_qty ?? 0),
      neededDate: String(r.needed_date),
      neededSession:
        r.needed_session === "afternoon" ? "afternoon" : "morning",
      notes: r.notes ? String(r.notes) : null,
      createdAt: String(r.created_at),
    };
  });

  const unitHppByProductId = new Map<string, number>();
  if (isAdmin) {
    for (const prod of activeProducts) {
      if (!prod.variant_id) continue;
      const hpp = hppByVariantId.get(prod.variant_id);
      if (hpp && hpp > 0) unitHppByProductId.set(prod.id, hpp);
    }
  }

  const openStockouts: OpenStockoutCardItem[] = (
    (openStockoutsRes.data ?? []) as Array<Record<string, unknown>>
  ).map((e) => {
    const locId = String(e.location_id);
    const prod = allProductsById.get(String(e.product_id));
    const src = String(e.source ?? "auto_sale");
    return {
      id: String(e.id),
      locationId: locId,
      locationLabel: locLabel(locId),
      productId: String(e.product_id),
      sku: prod?.sku ?? "-",
      productName: prod?.name ?? "Produk",
      stockedOutAt: String(e.stocked_out_at),
      source:
        src === "auto_online" ||
        src === "auto_disposal" ||
        src === "auto_opname" ||
        src === "manual"
          ? src
          : "auto_sale",
      notes: e.notes ? String(e.notes) : null,
    };
  });

  const rebalancingSuggestions = isAdmin
    ? computeRebalancingSuggestions(
        stockRows,
        normalizedBatches,
        productsById,
        locationsRes.data,
        nowMs,
        36,
        unitHppByProductId,
      )
    : [];

  return (
    <InventoryDashboardClient
      isAdmin={isAdmin}
      isCentralKitchen={isCentralKitchen}
      myOutletId={myOutletId}
      todayDate={todayDate}
      initialNowMs={nowMs}
      initialNowWibLocal={isoToWIBLocalInput(new Date(nowMs).toISOString())}
      locations={locationsRes.data}
      categories={categoriesRes.data.filter((c) => c.is_active)}
      activeProducts={activeProducts.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
      }))}
      activeProductsCount={activeProducts.length}
      stockRows={stockRows}
      expiringAlerts={expiringAlerts}
      lowStockAlerts={lowStockAlerts}
      delayedTransfers={delayedTransfers}
      recentLossAlerts={recentLossAlerts}
      openRestockRequests={openRestockRequests}
      openStockouts={openStockouts}
      rebalancingSuggestions={rebalancingSuggestions}
      pendingTransfersCount={pendingTransfersRes.count ?? 0}
      loadError={stockRes.error?.message ?? null}
    />
  );
}
