import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const revalidatePathMock = vi.fn();
const rpcMock = vi.fn();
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

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ rpc: rpcMock })),
}));

const LOC_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_LOC = "22222222-2222-4222-8222-222222222222";
const PROD_ID = "33333333-3333-4333-8333-333333333333";
const EVENT_ID = "44444444-4444-4444-8444-444444444444";

describe("inventory/stockoutActions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireProfileMock.mockResolvedValue({
      id: "u-kasir",
      role: "kasir",
      outlet_id: LOC_ID,
      location_type: "outlet",
    });
    rpcMock.mockResolvedValue({ data: EVENT_ID, error: null });
    checkAccessMock.mockResolvedValue(null);
  });

  it("blocks central kitchen accounts and locks kasir to own outlet", async () => {
    const { reportStockoutAction, resolveStockoutAction } = await import(
      "./stockoutActions"
    );

    requireProfileMock.mockResolvedValueOnce({
      id: "u-pro",
      role: "kasir",
      outlet_id: LOC_ID,
      location_type: "central_kitchen",
    });
    const proRes = await reportStockoutAction({
      location_id: LOC_ID,
      product_id: PROD_ID,
    });
    expect("error" in proRes).toBe(true);
    expect(rpcMock).not.toHaveBeenCalled();

    const okRes = await reportStockoutAction({
      location_id: OTHER_LOC, // must be overridden to LOC_ID
      product_id: PROD_ID,
      stocked_out_at: "2027-01-01T13:30",
      notes: "Habis sejak siang",
    });
    expect(okRes).toEqual({ ok: true, id: EVENT_ID });
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_report_stockout", {
      p_location_id: LOC_ID,
      p_product_id: PROD_ID,
      p_stocked_out_at: "2027-01-01T06:30:00.000Z",
      p_notes: "Habis sejak siang",
    });

    const badResolve = await resolveStockoutAction("bukan-uuid");
    expect("error" in badResolve).toBe(true);

    const resolveRes = await resolveStockoutAction(EVENT_ID);
    expect(resolveRes).toEqual({ ok: true });
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_resolve_stockout", {
      p_event_id: EVENT_ID,
    });
  });
});
