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
  invCategories: "masters:inv-categories",
  invProducts: "masters:inv-products",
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

export type CachedLocationRow = {
  id: string;
  code: string | null;
  name: string;
  location_type: "central_kitchen" | "outlet";
  is_active: boolean;
  created_at: string;
};

export type CachedInvCategoryRow = {
  id: string;
  code: string;
  name: string;
  icon: string | null;
  color: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
};

export type CachedInvProductRow = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  category_id: string | null;
  category_name: string | null;
  category_color: string | null;
  variant_id: string | null;
  variant_name: string | null;
  is_perishable: boolean;
  default_shelf_life_hours: number | null;
  expiry_warning_hours: number;
  expiry_discount_percent: number;
  min_stock: number;
  sort_order: number;
  is_active: boolean;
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

const loadCachedAllLocations = unstable_cache(
  async (): Promise<CachedLocationRow[]> => {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("outlets")
      .select("id,code,name,location_type,is_active,created_at")
      .order("location_type")
      .order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as CachedLocationRow[];
  },
  ["masters-all-locations"],
  {
    revalidate: MASTER_CACHE_TTL_SECONDS,
    tags: [MASTER_CACHE_TAGS.outlets],
  },
);

const loadCachedInvCategories = unstable_cache(
  async (): Promise<CachedInvCategoryRow[]> => {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("inv_categories")
      .select("id,code,name,icon,color,sort_order,is_active,created_at")
      .order("is_active", { ascending: false })
      .order("sort_order")
      .order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as CachedInvCategoryRow[];
  },
  ["masters-inv-categories"],
  {
    revalidate: MASTER_CACHE_TTL_SECONDS,
    tags: [MASTER_CACHE_TAGS.invCategories],
  },
);

const loadCachedInvProducts = unstable_cache(
  async (): Promise<CachedInvProductRow[]> => {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("inv_products")
      .select(
        "id,sku,name,unit,category_id,variant_id,is_perishable,default_shelf_life_hours,expiry_warning_hours,expiry_discount_percent,min_stock,sort_order,is_active,created_at,inv_categories(name,color),product_variants(name)",
      )
      .order("is_active", { ascending: false })
      .order("sort_order")
      .order("name");
    if (error) throw new Error(error.message);

    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
      const catRaw = row.inv_categories as
        | { name?: string | null; color?: string | null }
        | Array<{ name?: string | null; color?: string | null }>
        | null;
      const cat = Array.isArray(catRaw) ? catRaw[0] : catRaw;
      const varRaw = row.product_variants as
        | { name?: string | null }
        | Array<{ name?: string | null }>
        | null;
      const variant = Array.isArray(varRaw) ? varRaw[0] : varRaw;
      return {
        id: String(row.id),
        sku: String(row.sku),
        name: String(row.name),
        unit: String(row.unit),
        category_id: row.category_id ? String(row.category_id) : null,
        category_name: cat?.name ? String(cat.name) : null,
        category_color: cat?.color ? String(cat.color) : null,
        variant_id: row.variant_id ? String(row.variant_id) : null,
        variant_name: variant?.name ? String(variant.name) : null,
        is_perishable: Boolean(row.is_perishable),
        default_shelf_life_hours:
          row.default_shelf_life_hours === null ||
          row.default_shelf_life_hours === undefined
            ? null
            : Number(row.default_shelf_life_hours),
        expiry_warning_hours: Number(row.expiry_warning_hours ?? 24),
        expiry_discount_percent: Number(row.expiry_discount_percent ?? 0),
        min_stock: Number(row.min_stock ?? 0),
        sort_order: Number(row.sort_order ?? 0),
        is_active: Boolean(row.is_active),
        created_at: String(row.created_at),
      };
    });
  },
  ["masters-inv-products"],
  {
    revalidate: MASTER_CACHE_TTL_SECONDS,
    tags: [
      MASTER_CACHE_TAGS.invProducts,
      MASTER_CACHE_TAGS.invCategories,
      MASTER_CACHE_TAGS.products,
    ],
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

export async function getCachedAllLocations(): Promise<
  CachedResult<CachedLocationRow>
> {
  return safeCachedRead(loadCachedAllLocations);
}

export async function getCachedActiveInventoryLocations(): Promise<
  CachedResult<CachedLocationRow>
> {
  const res = await getCachedAllLocations();
  if (res.error) return { data: [], error: res.error };
  return {
    data: res.data.filter((loc) => loc.is_active),
    error: null,
  };
}

export async function getCachedInvCategories(): Promise<
  CachedResult<CachedInvCategoryRow>
> {
  return safeCachedRead(loadCachedInvCategories);
}

export async function getCachedInvProducts(): Promise<
  CachedResult<CachedInvProductRow>
> {
  return safeCachedRead(loadCachedInvProducts);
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
