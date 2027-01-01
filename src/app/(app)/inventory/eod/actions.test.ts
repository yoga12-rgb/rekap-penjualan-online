import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const rpcMock = vi.fn(async () => ({
  data: { sold: [], disposal: {}, stock_now: [] },
  error: null,
}));
const transfersRowsMock = vi.fn<
  () => Promise<{ data: Array<Record<string, unknown>>; error: null }>
>(async () => ({ data: [], error: null }));
const checkAccessMock = vi.fn(async (): Promise<string | null> => null);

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
  createClient: vi.fn(async () => ({
    rpc: rpcMock,
    from: () => ({
      select: () => ({
        in: () => ({
          or: () => ({
            gte: () => ({
              lte: () => ({
                order: () => ({
                  limit: transfersRowsMock,
                }),
              }),
            }),
          }),
        }),
      }),
    }),
  })),
}));

const LOC_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_LOC_ID = "99999999-9999-4999-8999-999999999999";

describe("inventory/eod/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    transfersRowsMock.mockResolvedValue({ data: [], error: null });
    checkAccessMock.mockResolvedValue(null);
    requireProfileMock.mockResolvedValue({
      id: "u-kasir",
      role: "kasir",
      outlet_id: LOC_ID,
      location_type: "outlet",
    });
  });

  it("blocks central kitchen, invalid date, and unauthorized outlet", async () => {
    const { loadEodReportAction } = await import("./actions");

    requireProfileMock.mockResolvedValueOnce({
      id: "u-pro",
      role: "kasir",
      outlet_id: LOC_ID,
      location_type: "central_kitchen",
    });
    expect((await loadEodReportAction(LOC_ID, "2027-01-01")).error).toBeTruthy();

    expect((await loadEodReportAction(LOC_ID, "invalid")).error).toBeTruthy();
    expect((await loadEodReportAction(OTHER_LOC_ID, "2027-01-01")).error).toBeTruthy();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("loads EOD report via fn_inv_eod_report and filters transfers by effective received/shipped WIB date", async () => {
    const { loadEodReportAction } = await import("./actions");

    transfersRowsMock.mockResolvedValueOnce({
      data: [
        {
          code: "TR-OVERNIGHT",
          from_location_id: OTHER_LOC_ID,
          to_location_id: LOC_ID,
          status: "received",
          created_at: "2027-01-01T16:00:00.000Z", // 23:00 WIB 1 Jan
          shipped_at: "2027-01-01T16:30:00.000Z",
          received_at: "2027-01-02T00:30:00.000Z", // 07:30 WIB 2 Jan
          inv_transfer_items: [{ product_id: "p-1", quantity: 5, received_qty: 5 }],
        },
        {
          code: "TR-YESTERDAY",
          from_location_id: OTHER_LOC_ID,
          to_location_id: LOC_ID,
          status: "received",
          created_at: "2027-01-01T02:00:00.000Z",
          shipped_at: "2027-01-01T02:30:00.000Z",
          received_at: "2027-01-01T03:00:00.000Z", // 10:00 WIB 1 Jan
          inv_transfer_items: [{ product_id: "p-1", quantity: 3, received_qty: 3 }],
        },
      ],
      error: null,
    });

    const res = await loadEodReportAction(LOC_ID, "2027-01-02");
    expect(res.error).toBeUndefined();
    expect(res.transfers.map((t) => t.code)).toEqual(["TR-OVERNIGHT"]);
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_eod_report", {
      p_location_id: LOC_ID,
      p_date: "2027-01-02",
    });
  });
});
