import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const revalidatePathMock = vi.fn();
const insertMock = vi.fn();
const outletRowMock = vi.fn();
const updateResultMock = vi.fn();
const checkAccessMock = vi.fn(async (): Promise<string | null> => null);

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("@/lib/inventoryAccess", () => ({
  checkInventoryActionAccess: checkAccessMock,
}));

vi.mock("@/lib/auth", () => ({
  requireProfile: requireProfileMock,
  isCentralKitchenProfile: (p: { role: string; location_type?: string | null }) =>
    p.role === "kasir" && p.location_type === "central_kitchen",
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: (table: string) => {
      if (table === "outlets") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => outletRowMock(),
            }),
          }),
        };
      }
      return {
        insert: (payload: unknown) => {
          insertMock(payload);
          return {
            select: () => ({
              single: async () => ({ data: { id: "req-1" }, error: null }),
            }),
          };
        },
        update: () => {
          const chain = {
            eq: () => chain,
            select: async () => updateResultMock(),
          };
          return chain;
        },
      };
    },
  })),
}));

const OUTLET_KASIR = "11111111-1111-4111-8111-111111111111";
const OUTLET_OTHER = "22222222-2222-4222-8222-222222222222";
const PROD_1 = "33333333-3333-4333-8333-333333333333";
const REQ_1 = "44444444-4444-4444-8444-444444444444";

describe("restockActions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    outletRowMock.mockResolvedValue({
      data: { id: OUTLET_KASIR, location_type: "outlet", is_active: true },
      error: null,
    });
    updateResultMock.mockResolvedValue({ data: [{ id: REQ_1 }], error: null });
    checkAccessMock.mockResolvedValue(null);
  });

  it("blocks PRO account, non-retail target, forces kasir outlet_id, and guards non-open updates", async () => {
    const { createRestockRequestAction, updateRestockRequestStatusAction } =
      await import("./restockActions");

    requireProfileMock.mockResolvedValueOnce({
      id: "pro-1",
      role: "kasir",
      outlet_id: OUTLET_KASIR,
      location_type: "central_kitchen",
    });
    const proDenied = await createRestockRequestAction({
      outlet_id: OUTLET_KASIR,
      product_id: PROD_1,
      requested_qty: 4,
      needed_date: "2027-01-02",
      needed_session: "morning",
    });
    expect(proDenied.error).toContain("Produksi");

    requireProfileMock.mockResolvedValue({
      id: "kasir-1",
      role: "kasir",
      outlet_id: OUTLET_KASIR,
      location_type: "outlet",
    });

    outletRowMock.mockResolvedValueOnce({
      data: { id: OUTLET_KASIR, location_type: "central_kitchen", is_active: true },
      error: null,
    });
    const nonOutletDenied = await createRestockRequestAction({
      outlet_id: OUTLET_KASIR,
      product_id: PROD_1,
      requested_qty: 4,
      needed_date: "2027-01-02",
      needed_session: "morning",
    });
    expect(nonOutletDenied.error).toContain("outlet retail");

    const createRes = await createRestockRequestAction({
      outlet_id: OUTLET_OTHER,
      product_id: PROD_1,
      requested_qty: 6,
      needed_date: "2027-01-02",
      needed_session: "morning",
      notes: "Order rombongan",
    });
    expect(createRes).toEqual({ ok: true, id: "req-1" });
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        outlet_id: OUTLET_KASIR,
        requested_qty: 6,
        status: "open",
      }),
    );

    const fulfillDenied = await updateRestockRequestStatusAction(
      REQ_1,
      "fulfilled",
    );
    expect(fulfillDenied.error).toContain("Hanya Super Admin");

    const cancelOk = await updateRestockRequestStatusAction(REQ_1, "cancelled");
    expect(cancelOk).toEqual({ ok: true });

    updateResultMock.mockResolvedValueOnce({ data: [], error: null });
    const alreadyDone = await updateRestockRequestStatusAction(REQ_1, "cancelled");
    expect(alreadyDone.error).toContain("sudah diproses");
  });
});
