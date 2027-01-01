import { redirect } from "next/navigation";
import { isCentralKitchenProfile, requireProfile } from "@/lib/auth";
import { requireInventoryPageAccess } from "@/lib/inventoryAccess";
import { todayWIBKey } from "@/lib/date";
import {
  getCachedActiveInventoryLocations,
  getCachedInvProducts,
} from "@/lib/mastersCache";
import { loadEodReportAction } from "./actions";
import { EodClient } from "./EodClient";

export const dynamic = "force-dynamic";

export default async function InventoryEodPage() {
  const profile = await requireProfile();
  await requireInventoryPageAccess(profile);
  if (isCentralKitchenProfile(profile)) {
    redirect("/inventory");
  }

  const isAdmin = profile.role === "super_admin";
  const myOutletId = profile.outlet_id;
  const todayWib = todayWIBKey();

  const [locationsRes, productsRes] = await Promise.all([
    getCachedActiveInventoryLocations(),
    getCachedInvProducts(),
  ]);

  const retailOutlets = locationsRes.data.filter(
    (l) => l.location_type === "outlet",
  );
  const allowedOutlets = isAdmin
    ? retailOutlets
    : retailOutlets.filter((l) => l.id === myOutletId);

  const defaultOutletId =
    allowedOutlets.find((l) => l.id === myOutletId)?.id ??
    allowedOutlets[0]?.id ??
    "";

  const initialRes = defaultOutletId
    ? await loadEodReportAction(defaultOutletId, todayWib)
    : { report: { sold: [], disposal: {}, stock_now: [] }, transfers: [] };

  const productSortEntries = productsRes.data.map(
    (p) => [p.id, p.sort_order] as [string, number],
  );

  return (
    <EodClient
      isAdmin={isAdmin}
      defaultOutletId={defaultOutletId}
      initialDateKey={todayWib}
      outlets={allowedOutlets}
      productSortEntries={productSortEntries}
      initialReport={initialRes.report}
      initialTransfers={initialRes.transfers}
      initialError={initialRes.error ?? null}
    />
  );
}
