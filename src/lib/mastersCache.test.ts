import { beforeEach, describe, expect, it, vi } from "vitest";

type CacheCall = {
  cb: (...args: unknown[]) => Promise<unknown>;
  keyParts?: string[];
  options?: { revalidate?: number | false; tags?: string[] };
};

const cacheCalls: CacheCall[] = [];
const unstableCacheMock = vi.fn(
  <T extends (...args: unknown[]) => Promise<unknown>>(
    cb: T,
    keyParts?: string[],
    options?: { revalidate?: number | false; tags?: string[] },
  ) => {
    cacheCalls.push({ cb, keyParts, options });
    return cb;
  },
);
const updateTagMock = vi.fn();

const fromMock = vi.fn();
const createAdminClientMock = vi.fn(() => ({
  from: fromMock,
}));

vi.mock("next/cache", () => ({
  unstable_cache: unstableCacheMock,
  updateTag: updateTagMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: createAdminClientMock,
}));

function buildOrderedQuery(result: { data: unknown; error: { message: string } | null }) {
  const chain: {
    select: ReturnType<typeof vi.fn>;
    eq: ReturnType<typeof vi.fn>;
    order: ReturnType<typeof vi.fn>;
    then: PromiseLike<unknown>["then"];
  } = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    then: (onFulfilled, onRejected) =>
      Promise.resolve(result).then(onFulfilled, onRejected),
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.order.mockReturnValue(chain);
  return chain;
}

describe("mastersCache", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fromMock.mockReset();
  });

  it("registers unstable_cache with 3600s TTL and correct tags including price cross-dependencies", async () => {
    vi.resetModules();
    cacheCalls.length = 0;

    const { MASTER_CACHE_TAGS, MASTER_CACHE_TTL_SECONDS } = await import(
      "./mastersCache"
    );

    expect(MASTER_CACHE_TTL_SECONDS).toBe(3600);
    expect(cacheCalls.length).toBeGreaterThanOrEqual(7);

    const byKey = new Map(
      cacheCalls.map((call) => [call.keyParts?.[0] ?? "", call.options]),
    );

    expect(byKey.get("masters-outlets")).toEqual({
      revalidate: 3600,
      tags: [MASTER_CACHE_TAGS.outlets],
    });
    expect(byKey.get("masters-merchants")).toEqual({
      revalidate: 3600,
      tags: [MASTER_CACHE_TAGS.merchants],
    });
    expect(byKey.get("masters-products-admin")).toEqual({
      revalidate: 3600,
      tags: [MASTER_CACHE_TAGS.products],
    });
    expect(byKey.get("masters-products-public")).toEqual({
      revalidate: 3600,
      tags: [MASTER_CACHE_TAGS.products],
    });
    expect(byKey.get("masters-product-prices")).toEqual({
      revalidate: 3600,
      tags: [
        MASTER_CACHE_TAGS.productPrices,
        MASTER_CACHE_TAGS.products,
        MASTER_CACHE_TAGS.merchants,
      ],
    });
    expect(byKey.get("masters-products-with-prices")).toEqual({
      revalidate: 3600,
      tags: [
        MASTER_CACHE_TAGS.products,
        MASTER_CACHE_TAGS.productPrices,
        MASTER_CACHE_TAGS.merchants,
      ],
    });
    expect(byKey.get("masters-statement-categories")).toEqual({
      revalidate: 3600,
      tags: [MASTER_CACHE_TAGS.statementCategories],
    });
    expect(byKey.get("statements-pending-count")).toEqual({
      revalidate: 300,
      tags: [MASTER_CACHE_TAGS.pendingStatements],
    });
    expect(byKey.get("masters-all-locations")).toEqual({
      revalidate: 3600,
      tags: [MASTER_CACHE_TAGS.outlets],
    });
    expect(byKey.get("masters-inv-categories")).toEqual({
      revalidate: 3600,
      tags: [MASTER_CACHE_TAGS.invCategories],
    });
    expect(byKey.get("masters-inv-products")).toEqual({
      revalidate: 3600,
      tags: [
        MASTER_CACHE_TAGS.invProducts,
        MASTER_CACHE_TAGS.invCategories,
        MASTER_CACHE_TAGS.products,
      ],
    });
  });

  it("getCachedPendingStatementsCount returns count and fails safe to 0 on DB error", async () => {
    vi.resetModules();
    cacheCalls.length = 0;

    const { getCachedPendingStatementsCount } = await import("./mastersCache");
    const pendingEntry = cacheCalls.find(
      (c) => c.keyParts?.[0] === "statements-pending-count",
    );
    expect(pendingEntry).toBeDefined();

    const okChain = {
      select: vi.fn(),
      eq: vi.fn(async () => ({ count: 7, error: null })),
    };
    okChain.select.mockReturnValue(okChain);
    fromMock.mockReturnValueOnce(okChain);
    await expect(getCachedPendingStatementsCount()).resolves.toBe(7);

    const errChain = {
      select: vi.fn(),
      eq: vi.fn(async () => ({ count: null, error: { message: "boom" } })),
    };
    errChain.select.mockReturnValue(errChain);
    fromMock.mockReturnValueOnce(errChain);
    await expect(getCachedPendingStatementsCount()).resolves.toBe(0);
  });

  it("filterOutletsForProfile scopes kasir outlets and maps to id/name", async () => {
    const { filterOutletsForProfile } = await import("./mastersCache");
    const outlets = [
      { id: "o1", name: "Ciputat", created_at: "2026-01-01T00:00:00Z" },
      { id: "o2", name: "Pahlawan", created_at: "2026-01-02T00:00:00Z" },
    ];

    expect(
      filterOutletsForProfile(outlets, { role: "super_admin", outlet_id: null }),
    ).toEqual([
      { id: "o1", name: "Ciputat" },
      { id: "o2", name: "Pahlawan" },
    ]);
    expect(
      filterOutletsForProfile(outlets, { role: "kasir", outlet_id: "o2" }),
    ).toEqual([{ id: "o2", name: "Pahlawan" }]);
    expect(
      filterOutletsForProfile(outlets, { role: "kasir", outlet_id: null }),
    ).toEqual([]);
  });

  it("getCachedPublicProducts and getCachedProductsWithPrices never select hpp", async () => {
    const pubQuery = buildOrderedQuery({
      data: [{ id: "p1", name: "SO", base_price: 25000 }],
      error: null,
    });
    const withPricesQuery = buildOrderedQuery({
      data: [
        {
          id: "p1",
          name: "SO",
          base_price: 25000,
          product_variant_prices: [],
        },
      ],
      error: null,
    });
    fromMock
      .mockReturnValueOnce(pubQuery)
      .mockReturnValueOnce(withPricesQuery);

    const { getCachedPublicProducts, getCachedProductsWithPrices } =
      await import("./mastersCache");

    await getCachedPublicProducts();
    await getCachedProductsWithPrices();

    expect(pubQuery.select).toHaveBeenCalledTimes(1);
    expect(String(pubQuery.select.mock.calls[0][0])).not.toContain("hpp");
    expect(withPricesQuery.select).toHaveBeenCalledTimes(1);
    expect(String(withPricesQuery.select.mock.calls[0][0])).not.toContain("hpp");
  });

  it("returns error object safely without caching DB errors", async () => {
    vi.resetModules();
    cacheCalls.length = 0;

    const { getCachedOutlets } = await import("./mastersCache");
    const outletsEntry = cacheCalls.find((c) => c.keyParts?.[0] === "masters-outlets");
    expect(outletsEntry).toBeDefined();

    const innerErrQuery = buildOrderedQuery({
      data: null,
      error: { message: "DB error" },
    });
    fromMock.mockReturnValueOnce(innerErrQuery);
    await expect(outletsEntry!.cb()).rejects.toThrow("DB error");

    const outerErrQuery = buildOrderedQuery({
      data: null,
      error: { message: "DB error" },
    });
    fromMock.mockReturnValueOnce(outerErrQuery);
    const result = await getCachedOutlets();

    expect(result).toEqual({
      data: [],
      error: { message: "DB error" },
    });
  });

  it("getCachedOutlets filters active retail outlets (location_type = 'outlet' and is_active = true)", async () => {
    vi.resetModules();
    cacheCalls.length = 0;

    const query = buildOrderedQuery({
      data: [{ id: "o1", name: "Ciputat", created_at: "2026-01-01T00:00:00Z" }],
      error: null,
    });
    fromMock.mockReturnValueOnce(query);

    const { getCachedOutlets } = await import("./mastersCache");
    const result = await getCachedOutlets();

    expect(result.error).toBeNull();
    expect(query.eq).toHaveBeenCalledWith("location_type", "outlet");
    expect(query.eq).toHaveBeenCalledWith("is_active", true);
  });

  it("invalidateMasterTags deduplicates tags and calls updateTag for each", async () => {
    const { invalidateMasterTags, MASTER_CACHE_TAGS } = await import(
      "./mastersCache"
    );

    invalidateMasterTags(
      MASTER_CACHE_TAGS.products,
      MASTER_CACHE_TAGS.productPrices,
      MASTER_CACHE_TAGS.products,
    );

    expect(updateTagMock).toHaveBeenCalledTimes(2);
    expect(updateTagMock).toHaveBeenNthCalledWith(1, MASTER_CACHE_TAGS.products);
    expect(updateTagMock).toHaveBeenNthCalledWith(
      2,
      MASTER_CACHE_TAGS.productPrices,
    );
  });
});
