import { requireProfile } from "@/lib/auth";
import { requireInventoryPageAccess } from "@/lib/inventoryAccess";
import { todayWIBKey } from "@/lib/date";
import {
  getCachedActiveInventoryLocations,
  getCachedInvCategories,
  getCachedInvProducts,
} from "@/lib/mastersCache";
import { loadInventoryMatrixAction } from "./actions";
import { MatrixClient } from "./MatrixClient";

export const dynamic = "force-dynamic";

export default async function InventoryMatrixPage() {
  const profile = await requireProfile();
  await requireInventoryPageAccess(profile);
  const isAdmin = profile.role === "super_admin";
  const myOutletId = profile.outlet_id;
  const todayWib = todayWIBKey();
  const defaultLocationId = isAdmin ? "" : (myOutletId ?? "");

  const [locationsRes, categoriesRes, productsRes, matrixRes] =
    await Promise.all([
      getCachedActiveInventoryLocations(),
      getCachedInvCategories(),
      getCachedInvProducts(),
      loadInventoryMatrixAction(todayWib, defaultLocationId || null),
    ]);

  const productCategoryEntries = productsRes.data.map(
    (p) => [p.id, p.category_id] as [string, string | null],
  );

  return (
    <MatrixClient
      isAdmin={isAdmin}
      defaultLocationId={defaultLocationId}
      todayWibKey={todayWib}
      locations={locationsRes.data}
      categories={categoriesRes.data.filter((c) => c.is_active)}
      productCategoryEntries={productCategoryEntries}
      initialRows={matrixRes.rows}
      initialError={matrixRes.error ?? null}
    />
  );
}
