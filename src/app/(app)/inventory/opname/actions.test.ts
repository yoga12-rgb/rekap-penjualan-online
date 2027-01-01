import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const revalidatePathMock = vi.fn();
const rpcMock = vi.fn(async () => ({ data: "op-id-1", error: null }));
const checkAccessMock = vi.fn(async (): Promise<string | null> => null);

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("@/lib/inventoryAccess", () => ({
  checkInventoryActionAccess: checkAccessMock,
}));

vi.mock("@/lib/auth", () => ({
  requireProfile: requireProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ rpc: rpcMock })),
}));

const LOC_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_LOC_ID = "99999999-9999-4999-8999-999999999999";
const PROD_1 = "22222222-2222-4222-8222-222222222222";

describe("inventory/opname/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkAccessMock.mockResolvedValue(null);
    requireProfileMock.mockResolvedValue({
      id: "u-kasir",
      role: "kasir",
      outlet_id: LOC_ID,
    });
  });

  it("rejects duplicate products, negative quantities, and cross-outlet opname", async () => {
    const { recordStockOpnameAction } = await import("./actions");

    const dupRes = await recordStockOpnameAction({
      location_id: LOC_ID,
      items: [
        { product_id: PROD_1, physical_qty: 5 },
        { product_id: PROD_1, physical_qty: 6 },
      ],
    });
    expect("error" in dupRes).toBe(true);

    const negRes = await recordStockOpnameAction({
      location_id: LOC_ID,
      items: [{ product_id: PROD_1, physical_qty: -1 }],
    });
    expect("error" in negRes).toBe(true);

    const locRes = await recordStockOpnameAction({
      location_id: OTHER_LOC_ID,
      items: [{ product_id: PROD_1, physical_qty: 3 }],
    });
    expect("error" in locRes).toBe(true);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("records stock opname via fn_inv_record_stock_opname", async () => {
    const { recordStockOpnameAction } = await import("./actions");

    const res = await recordStockOpnameAction({
      location_id: LOC_ID,
      notes: "Opname malam",
      items: [{ product_id: PROD_1, physical_qty: 8, notes: "Selisih +1" }],
    });
    expect(res).toEqual({ ok: true, opnameId: "op-id-1", count: 1 });
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_record_stock_opname", {
      p_location_id: LOC_ID,
      p_items: [{ product_id: PROD_1, physical_qty: 8, notes: "Selisih +1" }],
      p_notes: "Opname malam",
    });
  });
});
