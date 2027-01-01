import { isCentralKitchenProfile, requireProfile } from "@/lib/auth";
import {
  getCachedActiveInventoryLocations,
  getCachedInvCategories,
  getCachedInvProducts,
} from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import { InventoryDashboardClient } from "./InventoryDashboardClient";
import {
  computeExpiringBatchAlerts,
  computeLowStockAlerts,
  type InvStockSummaryRow,
} from "./inventoryData";

export const dynamic = "force-dynamic";

export default async function InventoryDashboardPage() {
  const profile = await requireProfile();
  const isAdmin = profile.role === "super_admin";
  const isCentralKitchen = isCentralKitchenProfile(profile);
  const myOutletId = profile.outlet_id;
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

  const [
    locationsRes,
    categoriesRes,
    productsRes,
    stockRes,
    batchesRes,
    pendingTransfersRes,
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
  const locationsById = new Map(locationsRes.data.map((l) => [l.id, l]));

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

  return (
    <InventoryDashboardClient
      isAdmin={isAdmin}
      isCentralKitchen={isCentralKitchen}
      myOutletId={myOutletId}
      locations={locationsRes.data}
      categories={categoriesRes.data.filter((c) => c.is_active)}
      activeProductsCount={activeProducts.length}
      stockRows={stockRows}
      expiringAlerts={expiringAlerts}
      lowStockAlerts={lowStockAlerts}
      pendingTransfersCount={pendingTransfersRes.count ?? 0}
      loadError={stockRes.error?.message ?? null}
    />
  );
}
