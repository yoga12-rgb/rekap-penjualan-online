import { requireAdmin } from "@/lib/auth";
import { getCachedInvCategories } from "@/lib/mastersCache";
import { CategoriesClient } from "./CategoriesClient";

export const dynamic = "force-dynamic";

export default async function InventoryCategoriesPage() {
  await requireAdmin();
  const { data } = await getCachedInvCategories();
  return <CategoriesClient rows={data} />;
}
