import { beforeEach, describe, expect, it, vi } from "vitest";

const getProfileMock = vi.fn();
const createClientMock = vi.fn();
const eqMock = vi.fn();
const isMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}));

vi.mock("@/lib/mastersCache", () => ({
  getCachedOutlets: vi.fn(async () => ({ data: [], error: null })),
  getCachedMerchantOptions: vi.fn(async () => ({ data: [], error: null })),
  getCachedPublicProducts: vi.fn(async () => ({ data: [], error: null })),
}));

function makeQueryChain(rows: unknown[]) {
  const result = { data: rows, error: null };
  const chain: Record<string, any> = {
    select: () => chain,
    gte: () => chain,
    lte: () => chain,
    order: () => chain,
    range: () => chain,
    eq: (...args: unknown[]) => {
      eqMock(...args);
      return chain;
    },
    is: (...args: unknown[]) => {
      isMock(...args);
      return chain;
    },
    or: () => chain,
    then: (
      onFulfilled?: (v: unknown) => unknown,
      onRejected?: (e: unknown) => unknown,
    ) => Promise.resolve(result).then(onFulfilled, onRejected),
  };
  return chain;
}

describe("GET /api/transactions/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated without querying DB", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { GET } = await import("./route");
    const res = await GET(
      new Request("http://localhost/api/transactions/export?from=2026-12-01&to=2026-12-02"),
    );
    expect(res.status).toBe(401);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("scopes kasir queries to profile.outlet_id and returns xlsx with security headers", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: "11111111-1111-4111-8111-111111111111",
    });
    createClientMock.mockResolvedValueOnce({
      from: () =>
        makeQueryChain([
          {
            id: "tx-1",
            order_id: "ord-1",
            order_number: "=CMD()",
            transaction_date: "2026-12-01T05:00:00.000Z",
            qty: 2,
            initial_price: 25000,
            deduction_fee: 10000,
            net_profit: 40000,
            company_expense: 0,
            total_hpp: 20000,
            is_fake: false,
            outlet_id: "11111111-1111-4111-8111-111111111111",
            food_merchant_id: "m-1",
            product_variant_id: "v-1",
            outlets: { name: "Sawangan" },
            food_merchants: { name: "GoFood", color: "#00aa13" },
            product_variants: { name: "+Abon Original" },
          },
        ]),
    });

    const { GET } = await import("./route");
    const res = await GET(
      new Request(
        "http://localhost/api/transactions/export?from=2026-12-01&to=2026-12-02&outlet=22222222-2222-4222-8222-222222222222&format=flat",
      ),
    );
    expect(res.status).toBe(200);
    expect(eqMock).toHaveBeenCalledWith(
      "outlet_id",
      "11111111-1111-4111-8111-111111111111",
    );
    expect(eqMock).not.toHaveBeenCalledWith(
      "outlet_id",
      "22222222-2222-4222-8222-222222222222",
    );
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Disposition")).toBe(
      'attachment; filename="detail_transaksi_2026-12-01_to_2026-12-02.xlsx"',
    );
  });
});
