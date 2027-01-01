import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockRequireAdmin,
  mockRequireProductionAccess,
  mockCheckInventoryActionAccess,
  mockRevalidatePath,
  mockRpc,
  mockFrom,
  mockAdminFrom,
} = vi.hoisted(() => ({
  mockRequireAdmin: vi.fn(),
  mockRequireProductionAccess: vi.fn(),
  mockCheckInventoryActionAccess: vi.fn(async (): Promise<string | null> => null),
  mockRevalidatePath: vi.fn(),
  mockRpc: vi.fn(),
  mockFrom: vi.fn(),
  mockAdminFrom: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireAdmin: mockRequireAdmin,
  requireProductionAccess: mockRequireProductionAccess,
}));

vi.mock("@/lib/inventoryAccess", () => ({
  checkInventoryActionAccess: mockCheckInventoryActionAccess,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    rpc: mockRpc,
    from: mockFrom,
  })),
  createAdminClient: vi.fn(() => ({
    from: mockAdminFrom,
  })),
}));

vi.mock("@/lib/mastersCache", () => ({
  getCachedAllLocations: vi.fn(async () => ({ data: [], error: null })),
  getCachedInvProducts: vi.fn(async () => ({ data: [], error: null })),
}));

import {
  createBulkTransfersFromPlanAction,
  deleteNationalHolidayAction,
  editProductionQtyAction,
  loadOpenRestockRequestsAction,
  loadProductionForecastAction,
  loadProductionPlanVsActualAction,
  loadQuickWinsAnalyticsAction,
  loadWasteValuationAction,
  recordProductionBatchAction,
  recordStockEntryAction,
  saveKitchenOrderConfigAction,
  saveNationalHolidayAction,
  voidProductionAction,
} from "./actions";

const LOC_ID = "11111111-1111-4111-8111-111111111111";
const PROD_1 = "22222222-2222-4222-8222-222222222222";
const BATCH_1 = "33333333-3333-4333-8333-333333333333";

describe("production actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdmin.mockResolvedValue({
      id: "admin-1",
      role: "super_admin",
      outlet_id: null,
    });
    mockRequireProductionAccess.mockResolvedValue({
      id: "admin-1",
      role: "super_admin",
      outlet_id: null,
    });
    mockCheckInventoryActionAccess.mockResolvedValue(null);
  });

  it("rejects duplicate products and invalid expiry order in recordProductionBatchAction", async () => {
    const dup = await recordProductionBatchAction({
      location_id: LOC_ID,
      produced_at: "2027-01-05T07:00",
      items: [
        { product_id: PROD_1, quantity: 4, expires_at: null },
        { product_id: PROD_1, quantity: 8, expires_at: null },
      ],
    });
    expect(dup.error).toContain("duplikat");
    expect(mockRpc).not.toHaveBeenCalled();

    const badExp = await recordProductionBatchAction({
      location_id: LOC_ID,
      produced_at: "2027-01-05T07:00",
      items: [
        {
          product_id: PROD_1,
          quantity: 4,
          expires_at: "2027-01-05T06:00",
        },
      ],
    });
    expect(badExp.error).toContain("setelah waktu produksi");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("records production batch and revalidates paths", async () => {
    mockRpc.mockResolvedValue({ data: [BATCH_1], error: null });
    const res = await recordProductionBatchAction({
      location_id: LOC_ID,
      produced_at: "2027-01-05T07:00",
      items: [
        {
          product_id: PROD_1,
          quantity: 4,
          expires_at: "2027-01-08T07:00",
        },
      ],
    });

    expect(res).toEqual({ ok: true, count: 1 });
    expect(mockRpc).toHaveBeenCalledWith(
      "fn_inv_record_production_batch",
      expect.objectContaining({
        p_location_id: LOC_ID,
        p_produced_at: "2027-01-05T00:00:00.000Z",
      }),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/inventory/production");
  });

  it("handles stock entry, edit qty, and void RPCs plus RPC error propagation", async () => {
    mockRpc.mockResolvedValueOnce({ data: BATCH_1, error: null });
    const entryRes = await recordStockEntryAction({
      product_id: PROD_1,
      location_id: LOC_ID,
      quantity: 10,
      entered_at: "2027-01-05T08:00",
      notes: "  Restok box  ",
    });
    expect(entryRes).toEqual({ ok: true, batchId: BATCH_1 });

    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    const editRes = await editProductionQtyAction({
      batch_id: BATCH_1,
      new_qty: 12,
      reason: "Koreksi",
    });
    expect(editRes).toEqual({ ok: true });

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: "Batch masih memiliki transfer pending" },
    });
    const voidRes = await voidProductionAction({
      batch_id: BATCH_1,
      reason: "Salah input",
    });
    expect(voidRes.error).toBe("Batch masih memiliki transfer pending");
  });

  it("validates forecast parameters, holidays, and kitchen order settings", async () => {
    const badForecast = await loadProductionForecastAction({
      targetDate: "2027-02-31",
      shift: "morning",
      lookbackDays: 56,
    });
    expect(badForecast.error).toContain("Tanggal target tidak valid");

    const badHoliday = await saveNationalHolidayAction({
      holiday_date: "bukan-tanggal",
      name: "Libur",
    });
    expect(badHoliday.error).toContain("Tanggal hari libur tidak valid");

    const delBad = await deleteNationalHolidayAction("2027-99-99");
    expect(delBad.error).toContain("Tanggal hari libur tidak valid");

    const badCfg = await saveKitchenOrderConfigAction({
      soBottomGrams: 100,
      soTopGrams: 50,
      spBottomGrams: 100,
      spTopGrams: 50,
      aoGrams: 175,
      apGrams: 175,
      boxesPerLoyang: 4,
      boluBoxesPerLoyang: 8,
      boluLoyangPerRecipe: 2,
      durianBoxesPerRecipe: 5,
      morningSharePct: 95,
      noteText: "Catatan",
    });
    expect(badCfg.error).toContain("90%");
  });

  it("loads forecast inputs with kitchen order config and saves valid config", async () => {
    mockRpc.mockResolvedValue({
      data: {
        sales_by_day: [],
        active_sale_dates: [],
        outlet_stock: [],
        in_transit: [],
        holidays: [{ holiday_date: "2027-01-01", name: "Tahun Baru" }],
        baselines: [],
      },
      error: null,
    });
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { value: { boxesPerLoyang: 6 } },
      error: null,
    });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const upsert = vi.fn().mockResolvedValue({ error: null });
    mockFrom.mockImplementation((table: string) => {
      if (table === "inv_settings") return { select, upsert };
      return { upsert };
    });

    const forecast = await loadProductionForecastAction({
      targetDate: "2027-01-05",
      shift: "morning",
      lookbackDays: 56,
    });
    expect(forecast.error).toBeUndefined();
    expect(forecast.inputs.holidays).toHaveLength(1);
    expect(forecast.kitchenConfig.boxesPerLoyang).toBe(6);

    const saved = await saveKitchenOrderConfigAction({
      soBottomGrams: 110,
      soTopGrams: 55,
      spBottomGrams: 100,
      spTopGrams: 50,
      aoGrams: 175,
      apGrams: 175,
      boxesPerLoyang: 4,
      boluBoxesPerLoyang: 8,
      boluLoyangPerRecipe: 2,
      durianBoxesPerRecipe: 5,
      morningSharePct: 55,
      noteText: "Siapkan sesuai takaran",
    });
    expect(saved.ok).toBe(true);
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it("allows PRO account at own location, blocks other location, and creates bulk transfers", async () => {
    const OTHER_LOC = "44444444-4444-4444-8444-444444444444";
    mockRequireProductionAccess.mockResolvedValue({
      id: "pro-1",
      role: "kasir",
      outlet_id: LOC_ID,
      location_type: "central_kitchen",
    });

    const blockedProd = await recordProductionBatchAction({
      location_id: OTHER_LOC,
      produced_at: "2027-01-05T07:00",
      items: [{ product_id: PROD_1, quantity: 4, expires_at: null }],
    });
    expect(blockedProd.error).toContain("lokasi sendiri");

    const blockedBulk = await createBulkTransfersFromPlanAction({
      from_location_id: OTHER_LOC,
      notes: "Uji",
      transfers: [
        { to_location_id: LOC_ID, items: [{ product_id: PROD_1, quantity: 2 }] },
      ],
    });
    expect(blockedBulk.error).toContain("lokasi sendiri");

    mockRpc.mockResolvedValueOnce({
      data: {
        created: [
          {
            transfer_id: BATCH_1,
            code: "TR-PRO-SWG-1-2027-01-05",
            to_location_id: OTHER_LOC,
            item_count: 1,
            total_qty: 4,
          },
        ],
      },
      error: null,
    });
    const okBulk = await createBulkTransfersFromPlanAction({
      from_location_id: LOC_ID,
      notes: "Distribusi pagi",
      transfers: [
        {
          to_location_id: OTHER_LOC,
          items: [{ product_id: PROD_1, quantity: 4 }],
        },
      ],
    });
    expect(okBulk.ok).toBe(true);
    expect(okBulk.created).toHaveLength(1);
    expect(mockRpc).toHaveBeenCalledWith(
      "fn_inv_create_transfers_bulk",
      expect.objectContaining({ p_from_location_id: LOC_ID }),
    );
  });

  it("passes stockouts from forecast RPC and loads quick wins analytics for admin", async () => {
    mockRpc.mockResolvedValueOnce({
      data: {
        sales_by_day: [],
        active_sale_dates: [],
        outlet_stock: [],
        in_transit: [],
        holidays: [],
        baselines: [],
        stockouts: [
          {
            shift_date: "2027-01-04",
            location_id: LOC_ID,
            product_id: PROD_1,
            lost_hours: 3,
          },
        ],
      },
      error: null,
    });
    mockFrom.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
    }));

    const forecast = await loadProductionForecastAction({
      targetDate: "2027-01-05",
      shift: "morning",
      lookbackDays: 56,
    });
    expect(forecast.inputs.stockouts).toHaveLength(1);

    mockRpc.mockResolvedValueOnce({
      data: {
        stockout: {
          total_events: 4,
          open_count: 1,
          total_lost_hours: 9.5,
          top_items: [],
        },
        sales_mix: {
          regular_qty: 100,
          clearance_qty: 12,
          clearance_avg_discount: 20,
          clearance_tx_count: 5,
          preorder_qty: 30,
          preorder_tx_count: 2,
        },
        shipping: {
          internal_ops_count: 6,
          third_party_count: 4,
          unspecified_count: 0,
          total_shipping_cost: 160000,
          third_party_avg_cost: 40000,
          avg_transit_hours: 1.8,
        },
      },
      error: null,
    });

    const analytics = await loadQuickWinsAnalyticsAction(
      "2027-01-01",
      "2027-01-07",
      "",
    );
    expect(analytics.error).toBeUndefined();
    expect(analytics.report?.shipping.total_shipping_cost).toBe(160000);
    expect(analytics.report?.sales_mix.preorder_qty).toBe(30);
    expect(mockRpc).toHaveBeenCalledWith("fn_inv_quick_wins_analytics", {
      p_from: "2027-01-01",
      p_to: "2027-01-07",
      p_location_id: null,
    });
  });

  it("loads plan vs actual, waste valuation, and open restock requests", async () => {
    const cacheMod = await import("@/lib/mastersCache");
    vi.mocked(cacheMod.getCachedAllLocations).mockResolvedValueOnce({
      data: [
        {
          id: LOC_ID,
          code: "PRO",
          name: "Produksi",
          location_type: "central_kitchen",
          is_active: true,
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      error: null,
    });
    mockFrom.mockImplementation((table: string) => {
      if (table === "inv_stock_movements") {
        return {
          select: () => ({
            in: () => ({
              in: () => ({
                gte: () => ({
                  lte: () => ({
                    limit: async () => ({
                      data: [
                        { product_id: PROD_1, movement_type: "production_in", quantity: 10, reference_type: "production" },
                        { product_id: PROD_1, movement_type: "transfer_out", quantity: 6, reference_type: "transfer" },
                        { product_id: PROD_1, movement_type: "production_in", quantity: 2, reference_type: "production_void" },
                      ],
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === "inv_stock_batches") {
        return {
          select: () => ({
            in: () => ({
              gt: async () => ({
                data: [
                  { product_id: PROD_1, remaining_qty: 4, expires_at: null },
                ],
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              order: () => ({
                limit: async () => ({
                  data: [
                    {
                      id: BATCH_1,
                      outlet_id: LOC_ID,
                      product_id: PROD_1,
                      requested_qty: 5,
                      needed_date: "2027-01-02",
                      needed_session: "morning",
                      notes: "Urgent",
                      created_at: "2027-01-01T00:00:00Z",
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        }),
      };
    });

    const pva = await loadProductionPlanVsActualAction("2027-01-01");
    expect(pva.error).toBeUndefined();
    expect(pva.actuals.producedByProduct[PROD_1]).toBe(10);
    expect(pva.actuals.shippedOutByProduct[PROD_1]).toBe(6);
    expect(pva.actuals.proStockByProduct[PROD_1]).toBe(4);

    mockRpc.mockResolvedValueOnce({
      data: {
        total_qty: 3,
        total_value: 54000,
        revenue_total: 1000000,
        waste_pct_of_revenue: 5.4,
        by_category: [],
        by_outlet: [],
        top_products: [],
      },
      error: null,
    });
    const waste = await loadWasteValuationAction("2027-01-01", "2027-01-07", "");
    expect(waste.error).toBeUndefined();
    expect(waste.report?.total_value).toBe(54000);

    const reqs = await loadOpenRestockRequestsAction();
    expect(reqs.error).toBeUndefined();
    expect(reqs.requests).toHaveLength(1);
    expect(reqs.requests[0].requested_qty).toBe(5);
  });

  it("blocks PRO account when inventory feature flag is disabled", async () => {
    mockRequireProductionAccess.mockResolvedValue({
      id: "pro-1",
      role: "kasir",
      outlet_id: LOC_ID,
      location_type: "central_kitchen",
    });
    mockCheckInventoryActionAccess.mockResolvedValue(
      "Fitur inventaris belum diaktifkan.",
    );

    const res = await recordProductionBatchAction({
      location_id: LOC_ID,
      produced_at: "2027-01-01T08:00",
      items: [{ product_id: PROD_1, quantity: 5 }],
    });
    expect(res.error).toBe("Fitur inventaris belum diaktifkan.");
    expect(mockRpc).not.toHaveBeenCalled();

    const reqs = await loadOpenRestockRequestsAction();
    expect(reqs).toEqual({
      requests: [],
      error: "Fitur inventaris belum diaktifkan.",
    });
  });
});
