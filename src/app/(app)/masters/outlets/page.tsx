import { requireAdmin } from "@/lib/auth";
import { getCachedOutlets } from "@/lib/mastersCache";
import { OutletsClient } from "./OutletsClient";

export const dynamic = "force-dynamic";

export default async function OutletsPage() {
  await requireAdmin();
  const { data } = await getCachedOutlets();
  return <OutletsClient rows={data} />;
}
