import { unstable_cache, updateTag } from "next/cache";
import type { Profile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

export const MASTER_CACHE_TTL_SECONDS = 3600;
export const PENDING_STATEMENTS_CACHE_TTL_SECONDS = 300;

export const MASTER_CACHE_TAGS = {
  outlets: "masters:outlets",
  merchants: "masters:merchants",
  products: "masters:products",
  productPrices: "masters:product-prices",
  statementCategories: "masters:statement-categories",
  pendingStatements: "statements:pending",
} as const;

export type MasterCacheTag =
  (typeof MASTER_CACHE_TAGS)[keyof typeof MASTER_CACHE_TAGS];

export type CachedResult<T> = {
  data: T[];
  error: { message: string } | null;
};

export type CachedOutletRow = {
  id: string;
  name: string;
  created_at: string;
};

export type CachedOutletOption = {
  id: string;
  name: string;
};

export type CachedMerchantRow = {
  id: string;
  name: string;
  color: string | null;
  created_at: string;
};

export type CachedMerchantOption = {
  id: string;
  name: string;
  color: string | null;
};

export type CachedAdminProductRow = {
  id: string;
  name: string;
  hpp: number;
  base_price: number;
  created_at: string;
};

export type CachedPublicProductRow = {
  id: string;
  name: string;
  base_price: number;
};

export type CachedProductVariantPriceRow = {
  product_variant_id: string;
  food_merchant_id: string;
  price: number;
};

export type CachedProductWithPricesRow = {
  id: string;
  name: string;
  base_price: number;
  product_variant_prices: Array<{
    food_merchant_id: string;
    price: number;
  }>;
};

export type CachedStatementCategoryRow = {
  id: string;
  name: string;
  description: string | null;
  color: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
};

async function safeCachedRead<T>(loader: () => Promise<T[]>): Promise<CachedResult<T>> {
  try {
    const data = await loader();
    return { data, error: null };
  } catch (err: unknown) {
    return {
      data: [],
      error: { message: err instanceof Error ? err.message : String(err) },
    };
  }
}

const loadCachedOutlets = unstable_cache(
  async (): Promise<CachedOutletRow[]> => {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("outlets")
      .select("id,name,created_at")
      .eq("location_type", "outlet")
      .eq("is_active", true)
      .order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as CachedOutletRow[];
  },
  ["masters-outlets"],
  {
    revalidate: MASTER_CACHE_TTL_SECONDS,
    tags: [MASTER_CACHE_TAGS.outlets],
  },
);

const loadCachedMerchants = unstable_cache(
  async (): Promise<CachedMerchantRow[]> => {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("food_merchants")
      .select("id,name,color,created_at")
      .order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as CachedMerchantRow[];
  },
  ["masters-merchants"],
  {
    revalidate: MASTER_CACHE_TTL_SECONDS,
    tags: [MASTER_CACHE_TAGS.merchants],
  },
);

const loadCachedAdminProducts = unstable_cache(
  async (): Promise<CachedAdminProductRow[]> => {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("product_variants")
      .select("id,name,hpp,base_price,created_at")
      .order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as CachedAdminProductRow[];
  },
  ["masters-products-admin"],
  {
    revalidate: MASTER_CACHE_TTL_SECONDS,
    tags: [MASTER_CACHE_TAGS.products],
  },
);

const loadCachedPublicProducts = unstable_cache(
  async (): Promise<CachedPublicProductRow[]> => {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("product_variants")
      .select("id,name,base_price")
      .order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as CachedPublicProductRow[];
  },
  ["masters-products-public"],
  {
    revalidate: MASTER_CACHE_TTL_SECONDS,
    tags: [MASTER_CACHE_TAGS.products],
  },
);

const loadCachedProductVariantPrices = unstable_cache(
  async (): Promise<CachedProductVariantPriceRow[]> => {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("product_variant_prices")
      .select("product_variant_id,food_merchant_id,price");
    if (error) throw new Error(error.message);
    return (data ?? []) as CachedProductVariantPriceRow[];
  },
  ["masters-product-prices"],
  {
    revalidate: MASTER_CACHE_TTL_SECONDS,
    tags: [
      MASTER_CACHE_TAGS.productPrices,
      MASTER_CACHE_TAGS.products,
      MASTER_CACHE_TAGS.merchants,
    ],
  },
);

const loadCachedProductsWithPrices = unstable_cache(
  async (): Promise<CachedProductWithPricesRow[]> => {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("product_variants")
      .select("id,name,base_price,product_variant_prices(food_merchant_id,price)")
      .order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as CachedProductWithPricesRow[];
  },
  ["masters-products-with-prices"],
  {
    revalidate: MASTER_CACHE_TTL_SECONDS,
    tags: [
      MASTER_CACHE_TAGS.products,
      MASTER_CACHE_TAGS.productPrices,
      MASTER_CACHE_TAGS.merchants,
    ],
  },
);

const loadCachedStatementCategories = unstable_cache(
  async (): Promise<CachedStatementCategoryRow[]> => {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("product_statement_categories")
      .select("id,name,description,color,is_active,sort_order,created_at")
      .order("is_active", { ascending: false })
      .order("sort_order")
      .order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as CachedStatementCategoryRow[];
  },
  ["masters-statement-categories"],
  {
    revalidate: MASTER_CACHE_TTL_SECONDS,
    tags: [MASTER_CACHE_TAGS.statementCategories],
  },
);

export function filterOutletsForProfile(
  outlets: CachedOutletRow[],
  profile: Pick<Profile, "role" | "outlet_id">,
): CachedOutletOption[] {
  if (profile.role === "kasir") {
    if (!profile.outlet_id) return [];
    return outlets
      .filter((outlet) => outlet.id === profile.outlet_id)
      .map((outlet) => ({ id: outlet.id, name: outlet.name }));
  }
  return outlets.map((outlet) => ({ id: outlet.id, name: outlet.name }));
}

export async function getCachedOutlets(): Promise<CachedResult<CachedOutletRow>> {
  return safeCachedRead(loadCachedOutlets);
}

export async function getCachedOutletsForProfile(
  profile: Pick<Profile, "role" | "outlet_id">,
): Promise<CachedResult<CachedOutletOption>> {
  const res = await getCachedOutlets();
  if (res.error) return { data: [], error: res.error };
  return {
    data: filterOutletsForProfile(res.data, profile),
    error: null,
  };
}

export async function getCachedMerchants(): Promise<CachedResult<CachedMerchantRow>> {
  return safeCachedRead(loadCachedMerchants);
}

export async function getCachedMerchantOptions(): Promise<
  CachedResult<CachedMerchantOption>
> {
  const res = await getCachedMerchants();
  if (res.error) return { data: [], error: res.error };
  return {
    data: res.data.map((m) => ({ id: m.id, name: m.name, color: m.color })),
    error: null,
  };
}

/** Hanya untuk halaman admin (berisi kolom hpp). */
export async function getCachedAdminProducts(): Promise<
  CachedResult<CachedAdminProductRow>
> {
  return safeCachedRead(loadCachedAdminProducts);
}

export async function getCachedPublicProducts(): Promise<
  CachedResult<CachedPublicProductRow>
> {
  return safeCachedRead(loadCachedPublicProducts);
}

export async function getCachedProductVariantPrices(): Promise<
  CachedResult<CachedProductVariantPriceRow>
> {
  return safeCachedRead(loadCachedProductVariantPrices);
}

export async function getCachedProductsWithPrices(): Promise<
  CachedResult<CachedProductWithPricesRow>
> {
  return safeCachedRead(loadCachedProductsWithPrices);
}

export async function getCachedStatementCategories(): Promise<
  CachedResult<CachedStatementCategoryRow>
> {
  return safeCachedRead(loadCachedStatementCategories);
}

const loadCachedPendingStatementsCount = unstable_cache(
  async (): Promise<number> => {
    const admin = createAdminClient();
    const { count, error } = await admin
      .from("product_statements")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending_spv");
    if (error) throw new Error(error.message);
    return count ?? 0;
  },
  ["statements-pending-count"],
  {
    revalidate: PENDING_STATEMENTS_CACHE_TTL_SECONDS,
    tags: [MASTER_CACHE_TAGS.pendingStatements],
  },
);

export async function getCachedPendingStatementsCount(): Promise<number> {
  try {
    return await loadCachedPendingStatementsCount();
  } catch {
    return 0;
  }
}

export function invalidateMasterTags(...tags: MasterCacheTag[]): void {
  const uniqueTags = Array.from(new Set(tags));
  for (const tag of uniqueTags) {
    updateTag(tag);
  }
}
