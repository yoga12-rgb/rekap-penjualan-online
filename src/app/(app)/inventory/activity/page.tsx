import { requireAdmin } from "@/lib/auth";
import { getCachedAllLocations } from "@/lib/mastersCache";
import { loadInventoryActivityAction } from "./actions";
import { ActivityClient } from "./ActivityClient";

export const dynamic = "force-dynamic";

export default async function InventoryActivityPage() {
  await requireAdmin();

  const [locationsRes, initialRes] = await Promise.all([
    getCachedAllLocations(),
    loadInventoryActivityAction({ page: 0 }),
  ]);

  return (
    <ActivityClient
      locations={locationsRes.data}
      initialRows={initialRes.rows}
      initialHasMore={initialRes.hasMore}
      initialError={initialRes.error ?? null}
    />
  );
}
