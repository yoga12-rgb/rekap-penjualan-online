import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminMock = vi.fn();
const revalidatePathMock = vi.fn();
const rpcMock = vi.fn(async () => ({ data: 1, error: null }));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("@/lib/auth", () => ({
  requireAdmin: requireAdminMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    rpc: rpcMock,
  })),
}));

const LOC_ID = "11111111-1111-4111-8111-111111111111";
const PROD_ID = "22222222-2222-4222-8222-222222222222";

describe("inventory/initial-stock/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminMock.mockResolvedValue({ id: "u-admin", role: "super_admin" });
  });

  it("rejects empty items and converts valid WIB dates to ISO before calling RPC", async () => {
    const { recordInitialStockBatch } = await import("./actions");

    const emptyRes = await recordInitialStockBatch([]);
    expect("error" in emptyRes).toBe(true);
    expect(rpcMock).not.toHaveBeenCalled();

    const okRes = await recordInitialStockBatch([
      {
        location_id: LOC_ID,
        product_id: PROD_ID,
        quantity: "12",
        produced_at: "2027-01-01",
        expires_at: "2027-01-04T00:00",
        notes: "  Stok pembukaan  ",
      },
    ]);
    expect(okRes).toEqual({ ok: true, count: 1 });
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_initial_stock_entry_batch", {
      p_items: [
        {
          location_id: LOC_ID,
          product_id: PROD_ID,
          quantity: 12,
          produced_at: "2026-12-31T17:00:00.000Z",
          expires_at: "2027-01-03T17:00:00.000Z",
          notes: "Stok pembukaan",
        },
      ],
    });
  });
});
