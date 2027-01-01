import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const revalidatePathMock = vi.fn();
const rpcMock = vi.fn(async () => ({ data: 3, error: null }));
const maybeSingleMock = vi.fn(async () => ({ data: { id: "33333333-3333-4333-8333-333333333333" }, error: null }));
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
  createClient: vi.fn(async () => ({
    rpc: rpcMock,
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: maybeSingleMock,
            }),
          }),
        }),
      }),
    }),
  })),
}));

const PROD_ID = "11111111-1111-4111-8111-111111111111";
const LOC_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_LOC_ID = "99999999-9999-4999-8999-999999999999";
const BATCH_ID = "33333333-3333-4333-8333-333333333333";

describe("inventory/stock/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkAccessMock.mockResolvedValue(null);
    requireProfileMock.mockResolvedValue({
      id: "u-kasir",
      role: "kasir",
      outlet_id: LOC_ID,
    });
  });

  it("rejects invalid quantity and unauthorized outlet", async () => {
    const { recordDisposalAction } = await import("./actions");

    const badQty = await recordDisposalAction({
      product_id: PROD_ID,
      location_id: LOC_ID,
      movement_type: "expired_out",
      quantity: 0,
    });
    expect("error" in badQty).toBe(true);
    expect(rpcMock).not.toHaveBeenCalled();

    const wrongLoc = await recordDisposalAction({
      product_id: PROD_ID,
      location_id: OTHER_LOC_ID,
      movement_type: "damage_out",
      quantity: 2,
    });
    expect(wrongLoc).toEqual({
      error: "Anda hanya bisa mencatat disposal di lokasi sendiri.",
    });
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("validates batch ownership and invokes fn_inv_record_disposal", async () => {
    const { recordDisposalAction } = await import("./actions");

    const res = await recordDisposalAction({
      product_id: PROD_ID,
      location_id: LOC_ID,
      movement_type: "expired_out",
      quantity: 3,
      batch_id: BATCH_ID,
      notes: "  Sudah lewat batas simpan ",
    });

    expect(res).toEqual({ ok: true, quantityTaken: 3 });
    expect(rpcMock).toHaveBeenCalledWith(
      "fn_inv_record_disposal",
      expect.objectContaining({
        p_product_id: PROD_ID,
        p_location_id: LOC_ID,
        p_quantity: 3,
        p_movement_type: "expired_out",
        p_batch_id: BATCH_ID,
        p_notes: "Sudah lewat batas simpan",
      }),
    );
    expect(revalidatePathMock).toHaveBeenCalledWith("/inventory/stock");
  });
});
