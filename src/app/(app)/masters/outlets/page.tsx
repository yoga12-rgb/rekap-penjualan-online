import { requireAdmin } from "@/lib/auth";
import { getCachedAllLocations } from "@/lib/mastersCache";
import { OutletsClient } from "./OutletsClient";

export const dynamic = "force-dynamic";

export default async function OutletsPage() {
  await requireAdmin();
  const { data } = await getCachedAllLocations();
  return <OutletsClient rows={data} />;
}
