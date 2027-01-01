import { requireProfile } from "@/lib/auth";
import {
  getCachedActiveInventoryLocations,
  getCachedInvCategories,
  getCachedInvProducts,
} from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import { InventoryDashboardClient } from "./InventoryDashboardClient";
import type { InvStockSummaryRow } from "./inventoryData";

export const dynamic = "force-dynamic";

export default async function InventoryDashboardPage() {
  const profile = await requireProfile();
  const supabase = await createClient();

  const [locationsRes, categoriesRes, productsRes, stockRes] =
    await Promise.all([
      getCachedActiveInventoryLocations(),
      getCachedInvCategories(),
      getCachedInvProducts(),
      supabase
        .from("v_inv_stock_per_location")
        .select("*")
        .order("sort_order")
        .order("product_name"),
    ]);

  const stockRows = (stockRes.data ?? []).map((r) => ({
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
  })) as InvStockSummaryRow[];

  return (
    <InventoryDashboardClient
      isAdmin={profile.role === "super_admin"}
      myOutletId={profile.outlet_id}
      locations={locationsRes.data}
      categories={categoriesRes.data.filter((c) => c.is_active)}
      activeProductsCount={productsRes.data.filter((p) => p.is_active).length}
      stockRows={stockRows}
      loadError={stockRes.error?.message ?? null}
    />
  );
}
