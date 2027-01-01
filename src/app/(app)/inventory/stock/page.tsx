import { requireProfile } from "@/lib/auth";
import { requireInventoryPageAccess } from "@/lib/inventoryAccess";
import {
  getCachedActiveInventoryLocations,
  getCachedInvCategories,
  getCachedInvProducts,
} from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import { firstParam } from "@/lib/date";
import { uuidParam } from "@/lib/utils";
import type { InvActiveBatchRow, InvStockSummaryRow } from "../inventoryData";
import { StockClient } from "./StockClient";

export const dynamic = "force-dynamic";

function getRequestNowMs(): number {
  return Date.now();
}

type SP = {
  alert?: string | string[];
  location?: string | string[];
};

export default async function InventoryStockPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const [profile, sp] = await Promise.all([requireProfile(), searchParams]);
  await requireInventoryPageAccess(profile);
  const isAdmin = profile.role === "super_admin";
  const myOutletId = profile.outlet_id;
  const supabase = await createClient();

  const rawAlert = firstParam(sp.alert);
  const initialAlert: "all" | "expiring" | "low" =
    rawAlert === "expiring" || rawAlert === "low" ? rawAlert : "all";
  const initialLocation = isAdmin
    ? uuidParam(firstParam(sp.location))
    : (myOutletId ?? "");

  let batchesQuery = supabase
    .from("inv_stock_batches")
    .select(
      "id, product_id, location_id, produced_at, expires_at, initial_qty, remaining_qty, notes",
    )
    .gt("remaining_qty", 0)
    .order("expires_at", { ascending: true, nullsFirst: false })
    .order("produced_at", { ascending: true })
    .limit(2000);
  if (!isAdmin && myOutletId) {
    batchesQuery = batchesQuery.eq("location_id", myOutletId);
  }

  const [locationsRes, categoriesRes, productsRes, stockRes, batchesRes] =
    await Promise.all([
      getCachedActiveInventoryLocations(),
      getCachedInvCategories(),
      getCachedInvProducts(),
      supabase
        .from("v_inv_stock_per_location")
        .select("*")
        .order("sort_order")
        .order("product_name"),
      batchesQuery,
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

  const batches = ((batchesRes.data ?? []) as Array<Record<string, unknown>>).map(
    (b) => ({
      id: String(b.id),
      product_id: String(b.product_id),
      location_id: String(b.location_id),
      produced_at: String(b.produced_at),
      expires_at: b.expires_at ? String(b.expires_at) : null,
      initial_qty: Number(b.initial_qty ?? 0),
      remaining_qty: Number(b.remaining_qty ?? 0),
      notes: b.notes ? String(b.notes) : null,
    }),
  ) as InvActiveBatchRow[];

  return (
    <StockClient
      isAdmin={isAdmin}
      myOutletId={myOutletId}
      initialNowMs={getRequestNowMs()}
      initialAlert={initialAlert}
      initialLocation={initialLocation}
      locations={locationsRes.data}
      categories={categoriesRes.data.filter((c) => c.is_active)}
      products={productsRes.data.filter((p) => p.is_active)}
      stockRows={stockRows}
      batches={batches}
      loadError={stockRes.error?.message ?? batchesRes.error?.message ?? null}
    />
  );
}
