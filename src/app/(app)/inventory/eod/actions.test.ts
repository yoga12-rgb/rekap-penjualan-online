import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const rpcMock = vi.fn(async () => ({
  data: { sold: [], disposal: {}, stock_now: [] },
  error: null,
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
                  limit: async () => ({ data: [], error: null }),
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

  it("loads EOD report via fn_inv_eod_report", async () => {
    const { loadEodReportAction } = await import("./actions");

    const res = await loadEodReportAction(LOC_ID, "2027-01-01");
    expect(res.error).toBeUndefined();
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_eod_report", {
      p_location_id: LOC_ID,
      p_date: "2027-01-01",
    });
  });
});
