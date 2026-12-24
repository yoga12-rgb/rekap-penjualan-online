import { requireAdmin } from "@/lib/auth";
import {
  getCachedAdminProducts,
  getCachedMerchantOptions,
  getCachedProductVariantPrices,
} from "@/lib/mastersCache";
import { ProductsClient } from "./ProductsClient";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  await requireAdmin();
  const [{ data: rows }, { data: merchants }, { data: prices }] = await Promise.all([
    getCachedAdminProducts(),
    getCachedMerchantOptions(),
    getCachedProductVariantPrices(),
  ]);
  return (
    <ProductsClient
      rows={rows as any}
      merchants={merchants as any}
      prices={prices as any}
    />
  );
}
