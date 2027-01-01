import { requireAdmin } from "@/lib/auth";
import { todayWIBKey } from "@/lib/date";
import {
  getCachedActiveInventoryLocations,
  getCachedInvProducts,
} from "@/lib/mastersCache";
import { InitialStockClient } from "./InitialStockClient";

export const dynamic = "force-dynamic";

export default async function InitialStockPage() {
  await requireAdmin();
  const [locationsRes, productsRes] = await Promise.all([
    getCachedActiveInventoryLocations(),
    getCachedInvProducts(),
  ]);

  return (
    <InitialStockClient
      locations={locationsRes.data}
      products={productsRes.data.filter((p) => p.is_active)}
      todayWib={todayWIBKey()}
    />
  );
}
