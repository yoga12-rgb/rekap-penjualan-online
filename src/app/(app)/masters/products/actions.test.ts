import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminMock = vi.fn();
const createClientMock = vi.fn();
const invalidateMasterTagsMock = vi.fn();
const revalidatePathMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireAdmin: requireAdminMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}));

vi.mock("@/lib/mastersCache", () => ({
  MASTER_CACHE_TAGS: {
    products: "masters:products",
    productPrices: "masters:product-prices",
  },
  invalidateMasterTags: invalidateMasterTagsMock,
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const M1 = "aaaa1111-1111-4111-8111-111111111111";
const M2 = "bbbb2222-2222-4222-8222-222222222222";

describe("bulkSaveProductCatalog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminMock.mockResolvedValue({ id: "admin-1", role: "super_admin" });
  });

  it("rejects invalid UUID, negative price, or empty payload without calling DB", async () => {
    const { bulkSaveProductCatalog } = await import("./actions");

    const emptyRes = await bulkSaveProductCatalog({ products: [], prices: [] });
    expect(emptyRes).toEqual({ error: "Tidak ada perubahan untuk disimpan" });

    const badUuidRes = await bulkSaveProductCatalog({
      products: [{ id: "not-a-uuid", hpp: 1000, base_price: 2000 }],
      prices: [],
    });
    expect("error" in badUuidRes && Boolean(badUuidRes.error)).toBe(true);

    const negPriceRes = await bulkSaveProductCatalog({
      products: [],
      prices: [{ product_variant_id: P1, food_merchant_id: M1, price: -500 }],
    });
    expect("error" in negPriceRes && Boolean(negPriceRes.error)).toBe(true);

    expect(createClientMock).not.toHaveBeenCalled();
    expect(invalidateMasterTagsMock).not.toHaveBeenCalled();
  });

  it("updates product_variants without name, batch-upserts non-null prices once, deletes null prices grouped by product, and invalidates caches", async () => {
    const variantUpdates: Array<{ payload: Record<string, unknown>; id: string }> = [];
    const upsertCalls: Array<{ rows: unknown[]; options: unknown }> = [];
    const deleteCalls: Array<{ productId: string; merchantIds: string[] }> = [];

    const fromMock = vi.fn((table: string) => {
      if (table === "product_variants") {
        return {
          update: (payload: Record<string, unknown>) => ({
            eq: async (_col: string, id: string) => {
              variantUpdates.push({ payload, id });
              return { error: null };
            },
          }),
        };
      }
      if (table === "product_variant_prices") {
        return {
          upsert: async (rows: unknown[], options: unknown) => {
            upsertCalls.push({ rows, options });
            return { error: null };
          },
          delete: () => ({
            eq: (_col: string, productId: string) => ({
              in: async (_inCol: string, merchantIds: string[]) => {
                deleteCalls.push({ productId, merchantIds });
                return { error: null };
              },
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    createClientMock.mockResolvedValue({ from: fromMock });

    const { bulkSaveProductCatalog } = await import("./actions");
    const res = await bulkSaveProductCatalog({
      products: [{ id: P1, hpp: 13000, base_price: 25000 }],
      prices: [
        { product_variant_id: P1, food_merchant_id: M1, price: 30000 },
        { product_variant_id: P2, food_merchant_id: M1, price: 15000 },
        { product_variant_id: P1, food_merchant_id: M2, price: null },
        { product_variant_id: P2, food_merchant_id: M2, price: null },
      ],
    });

    expect(res).toEqual({ ok: true, updatedProducts: 1, updatedPrices: 4 });
    expect(requireAdminMock).toHaveBeenCalledTimes(1);
    expect(variantUpdates).toEqual([
      { payload: { hpp: 13000, base_price: 25000 }, id: P1 },
    ]);
    expect(upsertCalls).toHaveLength(1);
    expect(upsertCalls[0]).toEqual({
      rows: [
        { product_variant_id: P1, food_merchant_id: M1, price: 30000 },
        { product_variant_id: P2, food_merchant_id: M1, price: 15000 },
      ],
      options: { onConflict: "product_variant_id,food_merchant_id" },
    });
    expect(deleteCalls).toEqual([
      { productId: P1, merchantIds: [M2] },
      { productId: P2, merchantIds: [M2] },
    ]);
    expect(invalidateMasterTagsMock).toHaveBeenCalledTimes(1);
    expect(invalidateMasterTagsMock).toHaveBeenCalledWith(
      "masters:products",
      "masters:product-prices",
    );
    expect(revalidatePathMock).toHaveBeenCalledWith("/masters/products");
    expect(revalidatePathMock).toHaveBeenCalledWith("/transactions");
    expect(revalidatePathMock).toHaveBeenCalledWith("/dashboard");
  });

  it("skips product_variants and dashboard revalidation for price-only batch saves", async () => {
    const tables: string[] = [];
    createClientMock.mockResolvedValue({
      from: (table: string) => {
        tables.push(table);
        return {
          upsert: async () => ({ error: null }),
        };
      },
    });

    const { bulkSaveProductCatalog } = await import("./actions");
    const res = await bulkSaveProductCatalog({
      products: [],
      prices: [{ product_variant_id: P1, food_merchant_id: M1, price: 28000 }],
    });

    expect(res).toEqual({ ok: true, updatedProducts: 0, updatedPrices: 1 });
    expect(tables).toEqual(["product_variant_prices"]);
    expect(invalidateMasterTagsMock).toHaveBeenCalledTimes(1);
    expect(invalidateMasterTagsMock).toHaveBeenCalledWith("masters:product-prices");
    expect(revalidatePathMock).toHaveBeenCalledWith("/masters/products");
    expect(revalidatePathMock).toHaveBeenCalledWith("/transactions");
    expect(revalidatePathMock).not.toHaveBeenCalledWith("/dashboard");
  });

  it("returns error and skips cache invalidation when Supabase fails", async () => {
    createClientMock.mockResolvedValue({
      from: () => ({
        upsert: async () => ({ error: { message: "DB gagal" } }),
      }),
    });

    const { bulkSaveProductCatalog } = await import("./actions");
    const res = await bulkSaveProductCatalog({
      products: [],
      prices: [{ product_variant_id: P1, food_merchant_id: M1, price: 28000 }],
    });

    expect(res).toEqual({ error: "DB gagal" });
    expect(invalidateMasterTagsMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});
