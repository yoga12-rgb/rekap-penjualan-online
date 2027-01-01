import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const revalidatePathMock = vi.fn();
const rpcMock = vi.fn(async () => ({ data: "sale-uuid-1", error: null }));
const checkAccessMock = vi.fn(async (): Promise<string | null> => null);

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("@/lib/inventoryAccess", () => ({
  checkInventoryActionAccess: checkAccessMock,
}));

vi.mock("@/lib/auth", () => ({
  requireProfile: requireProfileMock,
  isCentralKitchenProfile: (p: { location_type?: string | null }) =>
    p.location_type === "central_kitchen",
}));

vi.mock("@/lib/mastersCache", () => ({
  getCachedAllLocations: vi.fn(async () => ({ data: [], error: null })),
  getCachedInvProducts: vi.fn(async () => ({ data: [], error: null })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ rpc: rpcMock })),
  createAdminClient: vi.fn(() => ({})),
}));

const LOC_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_LOC_ID = "99999999-9999-4999-8999-999999999999";
const PROD_ID = "22222222-2222-4222-8222-222222222222";
const SALE_ID = "33333333-3333-4333-8333-333333333333";

describe("inventory/sales/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkAccessMock.mockResolvedValue(null);
    requireProfileMock.mockResolvedValue({
      id: "u-kasir",
      role: "kasir",
      outlet_id: LOC_ID,
      location_type: "outlet",
    });
  });

  it("blocks central kitchen accounts and cross-outlet sales", async () => {
    const { createInventorySaleAction } = await import("./actions");

    requireProfileMock.mockResolvedValueOnce({
      id: "u-pro",
      role: "kasir",
      outlet_id: LOC_ID,
      location_type: "central_kitchen",
    });

    const proRes = await createInventorySaleAction({
      location_id: LOC_ID,
      occurred_at: "2027-01-01T10:00",
      items: [{ product_id: PROD_ID, quantity: 1 }],
    });
    expect("error" in proRes).toBe(true);
    expect(rpcMock).not.toHaveBeenCalled();

    const otherRes = await createInventorySaleAction({
      location_id: OTHER_LOC_ID,
      occurred_at: "2027-01-01T10:00",
      items: [{ product_id: PROD_ID, quantity: 1 }],
    });
    expect("error" in otherRes).toBe(true);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("records sales via fn_inv_record_sale and voids via fn_inv_void_sale", async () => {
    const { createInventorySaleAction, voidInventorySaleAction } = await import(
      "./actions"
    );

    const saleRes = await createInventorySaleAction({
      location_id: LOC_ID,
      occurred_at: "2027-01-01T10:00",
      notes: "Order kasir",
      sale_type: "clearance",
      discount_percent: 25,
      items: [{ product_id: PROD_ID, quantity: 2, override_batch_id: null }],
    });
    expect(saleRes).toEqual({ ok: true, saleId: "sale-uuid-1" });
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_record_sale", {
      p_location_id: LOC_ID,
      p_occurred_at: "2027-01-01T03:00:00.000Z",
      p_notes: "Order kasir",
      p_sale_type: "clearance",
      p_discount_percent: 25,
      p_items: [
        {
          product_id: PROD_ID,
          quantity: 2,
          override_batch_id: null,
        },
      ],
    });

    const voidRes = await voidInventorySaleAction(SALE_ID, "Salah input");
    expect(voidRes).toEqual({ ok: true });
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_void_sale", {
      p_sale_id: SALE_ID,
      p_reason: "Salah input",
    });
  });
});
