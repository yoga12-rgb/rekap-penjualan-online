import { requireAdmin } from "@/lib/auth";
import { getCachedMerchants } from "@/lib/mastersCache";
import { MerchantsClient } from "./MerchantsClient";

export const dynamic = "force-dynamic";

export default async function MerchantsPage() {
  await requireAdmin();
  const { data } = await getCachedMerchants();
  return <MerchantsClient rows={data as any} />;
}
