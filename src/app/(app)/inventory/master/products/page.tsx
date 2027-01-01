import { requireAdmin } from "@/lib/auth";
import {
  getCachedInvCategories,
  getCachedInvProducts,
  getCachedPublicProducts,
} from "@/lib/mastersCache";
import { ProductsClient } from "./ProductsClient";

export const dynamic = "force-dynamic";

export default async function InventoryProductsPage() {
  await requireAdmin();
  const [productsRes, categoriesRes, variantsRes] = await Promise.all([
    getCachedInvProducts(),
    getCachedInvCategories(),
    getCachedPublicProducts(),
  ]);

  return (
    <ProductsClient
      rows={productsRes.data}
      categories={categoriesRes.data}
      variants={variantsRes.data.map((v) => ({ id: v.id, name: v.name }))}
    />
  );
}
