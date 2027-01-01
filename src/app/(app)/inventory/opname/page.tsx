import { requireProfile } from "@/lib/auth";
import { requireInventoryPageAccess } from "@/lib/inventoryAccess";
import {
  getCachedActiveInventoryLocations,
  getCachedAllLocations,
  getCachedInvCategories,
  getCachedInvProducts,
} from "@/lib/mastersCache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { OpnameClient, type OpnameHistoryRow } from "./OpnameClient";
import { loadOpnameLocationStockAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function InventoryOpnamePage() {
  const profile = await requireProfile();
  await requireInventoryPageAccess(profile);
  const isAdmin = profile.role === "super_admin";
  const myOutletId = profile.outlet_id;
  const supabase = await createClient();

  const [locationsRes, allLocationsRes, categoriesRes, productsRes] =
    await Promise.all([
      getCachedActiveInventoryLocations(),
      getCachedAllLocations(),
      getCachedInvCategories(),
      getCachedInvProducts(),
    ]);

  const allowedLocations = isAdmin
    ? locationsRes.data
    : locationsRes.data.filter((l) => l.id === myOutletId);

  const defaultLocationId =
    allowedLocations.find((l) => l.id === myOutletId)?.id ??
    allowedLocations[0]?.id ??
    "";

  let historyQuery = supabase
    .from("inv_stock_opnames")
    .select(
      "id, location_id, occurred_at, notes, created_by, inv_stock_opname_items(product_id, system_qty, physical_qty, variance, notes)",
    )
    .order("occurred_at", { ascending: false })
    .limit(30);
  if (!isAdmin && myOutletId) {
    historyQuery = historyQuery.eq("location_id", myOutletId);
  }

  const [initialStockRes, historyRes] = await Promise.all([
    defaultLocationId
      ? loadOpnameLocationStockAction(defaultLocationId)
      : Promise.resolve({ stockMap: {}, error: undefined }),
    historyQuery,
  ]);

  const rawHistory = (historyRes.data ?? []) as Array<Record<string, unknown>>;
  const actorIds = Array.from(
    new Set(
      rawHistory
        .map((r) => (r.created_by ? String(r.created_by) : null))
        .filter((v): v is string => Boolean(v)),
    ),
  );

  const actorNameMap = new Map<string, string>();
  if (actorIds.length > 0) {
    const admin = createAdminClient();
    const { data: profilesData } = await admin
      .from("profiles")
      .select("id, full_name")
      .in("id", actorIds);
    for (const p of (profilesData ?? []) as Array<Record<string, unknown>>) {
      actorNameMap.set(String(p.id), p.full_name ? String(p.full_name) : "User");
    }
  }

  const locationMap = new Map(allLocationsRes.data.map((l) => [l.id, l]));
  const productMap = new Map(productsRes.data.map((p) => [p.id, p]));

  const history: OpnameHistoryRow[] = rawHistory.map((r) => {
    const loc = locationMap.get(String(r.location_id));
    const itemsRaw = Array.isArray(r.inv_stock_opname_items)
      ? (r.inv_stock_opname_items as Array<Record<string, unknown>>)
      : [];
    return {
      id: String(r.id),
      locationName: loc?.name ?? "Lokasi",
      locationCode: loc?.code ?? null,
      occurredAt: String(r.occurred_at),
      notes: r.notes ? String(r.notes) : null,
      createdByName: r.created_by
        ? (actorNameMap.get(String(r.created_by)) ?? null)
        : null,
      items: itemsRaw.map((it) => {
        const pid = String(it.product_id);
        const prod = productMap.get(pid);
        return {
          productId: pid,
          sku: prod?.sku ?? "-",
          productName: prod?.name ?? "Produk",
          unit: prod?.unit ?? "pcs",
          systemQty: Number(it.system_qty ?? 0),
          physicalQty: Number(it.physical_qty ?? 0),
          variance: Number(it.variance ?? 0),
          notes: it.notes ? String(it.notes) : null,
        };
      }),
    };
  });

  return (
    <OpnameClient
      isAdmin={isAdmin}
      defaultLocationId={defaultLocationId}
      locations={allowedLocations}
      categories={categoriesRes.data.filter((c) => c.is_active)}
      products={productsRes.data.filter((p) => p.is_active)}
      initialSystemStock={initialStockRes.stockMap}
      history={history}
      loadError={initialStockRes.error ?? historyRes.error?.message ?? null}
    />
  );
}
