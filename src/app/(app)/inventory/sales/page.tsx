import { redirect } from "next/navigation";
import { isCentralKitchenProfile, requireProfile } from "@/lib/auth";
import { requireInventoryPageAccess } from "@/lib/inventoryAccess";
import { todayWIBKey } from "@/lib/date";
import {
  getCachedActiveInventoryLocations,
  getCachedInvCategories,
  getCachedInvProducts,
} from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import type { InvActiveBatchRow } from "../inventoryData";
import { loadSalesHistoryAction } from "./actions";
import { InventorySalesClient } from "./InventorySalesClient";

export const dynamic = "force-dynamic";

function getRequestNowMs(): number {
  return Date.now();
}

export default async function InventorySalesPage() {
  const profile = await requireProfile();
  await requireInventoryPageAccess(profile);
  if (isCentralKitchenProfile(profile)) {
    redirect("/inventory");
  }

  const isAdmin = profile.role === "super_admin";
  const myOutletId = profile.outlet_id;
  const todayWib = todayWIBKey();
  const initialNowMs = getRequestNowMs();
  const supabase = await createClient();

  const [locationsRes, categoriesRes, productsRes, historyRes] =
    await Promise.all([
      getCachedActiveInventoryLocations(),
      getCachedInvCategories(),
      getCachedInvProducts(),
      loadSalesHistoryAction(todayWib, isAdmin ? null : myOutletId),
    ]);

  const retailLocations = locationsRes.data.filter(
    (l) => l.location_type === "outlet",
  );
  const allowedLocations = isAdmin
    ? retailLocations
    : retailLocations.filter((l) => l.id === myOutletId);

  let batchesQuery = supabase
    .from("inv_stock_batches")
    .select(
      "id, product_id, location_id, produced_at, expires_at, initial_qty, remaining_qty, notes",
    )
    .gt("remaining_qty", 0)
    .order("expires_at", { ascending: true, nullsFirst: false })
    .order("produced_at", { ascending: true })
    .limit(3000);

  if (allowedLocations.length > 0) {
    batchesQuery = batchesQuery.in(
      "location_id",
      allowedLocations.map((l) => l.id),
    );
  }

  const batchesRes =
    allowedLocations.length === 0
      ? { data: [], error: null }
      : await batchesQuery;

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
    <InventorySalesClient
      currentUserId={profile.id}
      isAdmin={isAdmin}
      myOutletId={myOutletId}
      todayWibKey={todayWib}
      initialNowMs={initialNowMs}
      outlets={allowedLocations}
      categories={categoriesRes.data.filter((c) => c.is_active)}
      products={productsRes.data.filter((p) => p.is_active)}
      batches={batches}
      initialHistory={historyRes.rows}
      loadError={batchesRes.error?.message ?? historyRes.error ?? null}
    />
  );
}
