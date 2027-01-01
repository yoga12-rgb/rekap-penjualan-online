import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const rpcMock = vi.fn(async () => ({ data: [], error: null }));
const checkAccessMock = vi.fn(async (): Promise<string | null> => null);

vi.mock("@/lib/inventoryAccess", () => ({
  checkInventoryActionAccess: checkAccessMock,
}));

vi.mock("@/lib/auth", () => ({
  requireProfile: requireProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ rpc: rpcMock })),
  createAdminClient: vi.fn(() => ({})),
}));

const PROD_ID = "11111111-1111-4111-8111-111111111111";
const LOC_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_LOC_ID = "99999999-9999-4999-8999-999999999999";

describe("inventory/matrix/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkAccessMock.mockResolvedValue(null);
    requireProfileMock.mockResolvedValue({
      id: "u-kasir",
      role: "kasir",
      outlet_id: LOC_ID,
    });
  });

  it("forces kasir location scope and rejects invalid date", async () => {
    const { loadInventoryMatrixAction } = await import("./actions");

    expect((await loadInventoryMatrixAction("invalid")).error).toBeTruthy();
    expect(rpcMock).not.toHaveBeenCalled();

    await loadInventoryMatrixAction("2027-01-01", OTHER_LOC_ID);
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_matrix", {
      p_date: "2027-01-01",
      p_location_id: LOC_ID,
    });
  });

  it("guards drilldown outlet access and invokes fn_inv_matrix_cell", async () => {
    const { loadMatrixCellDrilldownAction } = await import("./actions");

    expect(
      (
        await loadMatrixCellDrilldownAction(
          PROD_ID,
          OTHER_LOC_ID,
          "2027-01-01",
          "sold",
        )
      ).error,
    ).toBeTruthy();

    await loadMatrixCellDrilldownAction(PROD_ID, LOC_ID, "2027-01-01", "sold");
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_matrix_cell", {
      p_product_id: PROD_ID,
      p_location_id: LOC_ID,
      p_date: "2027-01-01",
      p_kind: "sold",
    });
  });
});
