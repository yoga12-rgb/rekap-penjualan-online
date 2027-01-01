import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const isInvEnabledMock = vi.fn(async () => true);
const checkInvAccessMock = vi.fn(async (): Promise<string | null> => null);
const revalidatePathMock = vi.fn();
const fromMock = vi.fn();
const rpcMock = vi.fn();
const createClientMock = vi.fn(async () => ({
  from: fromMock,
  rpc: rpcMock,
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("@/lib/auth", () => ({
  requireProfile: requireProfileMock,
}));

vi.mock("@/lib/inventoryAccess", () => ({
  isInventoryEnabledForProfile: isInvEnabledMock,
  checkInventoryActionAccess: checkInvAccessMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}));

const OUTLET_ADMIN = "11111111-1111-4111-8111-111111111111";
const OUTLET_KASIR = "22222222-2222-4222-8222-222222222222";
const MERCHANT_ID = "33333333-3333-4333-8333-333333333333";
const VARIANT_1 = "44444444-4444-4444-8444-444444444444";
const ORDER_ID = "55555555-5555-4555-8555-555555555555";

describe("transactions/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fromMock.mockReset();
    rpcMock.mockReset();
    isInvEnabledMock.mockResolvedValue(true);
    checkInvAccessMock.mockResolvedValue(null);
    rpcMock.mockResolvedValue({ data: { status: "synced", deducted_count: 1, missing_items: [] }, error: null });
  });

  it("splitFeeProportional distributes fee proportionally and puts rounding remainder on largest line", async () => {
    const { splitFeeProportional } = await import("./transactionFormUtils");
    expect(
      splitFeeProportional([{ gross: 100 }, { gross: 100 }, { gross: 100 }], 10),
    ).toEqual([4, 3, 3]);
    expect(splitFeeProportional([{ gross: 10000 }, { gross: 50000 }], 1000)).toEqual([
      167, 833,
    ]);
    expect(splitFeeProportional([{ gross: 0 }], 500)).toEqual([0]);
    expect(splitFeeProportional([{ gross: 50000 }], 0)).toEqual([0]);
  });

  it("createOrder rejects deduction_fee greater than totalGross", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "u-1",
      role: "super_admin",
      outlet_id: null,
    });
    const { createOrder } = await import("./actions");
    const res = await createOrder({
      outlet_id: OUTLET_ADMIN,
      food_merchant_id: MERCHANT_ID,
      transaction_date: "2026-12-29T10:00",
      deduction_fee: 60000,
      items: [{ product_variant_id: VARIANT_1, qty: 2, initial_price: 25000 }],
    });
    expect(res).toEqual({
      error: "Potongan/komisi tidak boleh melebihi total omset",
    });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("createOrder rejects fake order when company_expense is less than net total", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "u-1",
      role: "super_admin",
      outlet_id: null,
    });
    const { createOrder } = await import("./actions");
    const res = await createOrder({
      outlet_id: OUTLET_ADMIN,
      food_merchant_id: MERCHANT_ID,
      transaction_date: "2026-12-29T10:00",
      deduction_fee: 10000,
      is_fake: true,
      company_expense: 30000, // net is 40000
      items: [{ product_variant_id: VARIANT_1, qty: 2, initial_price: 25000 }],
    });
    expect(res).toEqual({
      error: "Pengeluaran perusahaan tidak boleh lebih kecil dari pendapatan bersih",
    });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("createOrder forces kasir outlet_id and inserts rows with HPP", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: OUTLET_KASIR,
    });
    const insertMock = vi.fn(async () => ({ error: null }));
    fromMock.mockImplementation((table: string) => {
      if (table === "product_variants") {
        return {
          select: () => ({
            in: async () => ({
              data: [{ id: VARIANT_1, hpp: 12000 }],
              error: null,
            }),
          }),
        };
      }
      if (table === "transactions") {
        return { insert: insertMock };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const { createOrder } = await import("./actions");
    const res = await createOrder({
      outlet_id: OUTLET_ADMIN, // must be overridden by OUTLET_KASIR
      order_number: " GF-001 ",
      food_merchant_id: MERCHANT_ID,
      transaction_date: "2026-12-29T10:00",
      deduction_fee: 10000,
      items: [{ product_variant_id: VARIANT_1, qty: 2, initial_price: 25000 }],
    });
    expect(res).toMatchObject({ ok: true, stockSync: { status: "synced" } });
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_sync_online_order", expect.any(Object));
    expect(insertMock).toHaveBeenCalledTimes(1);
    const insertedRows = (insertMock.mock.calls as unknown[][])[0][0] as Array<
      Record<string, unknown>
    >;
    expect(insertedRows[0].outlet_id).toBe(OUTLET_KASIR);
    expect(insertedRows[0].order_number).toBe("GF-001");
    expect(insertedRows[0].total_hpp).toBe(24000);
    expect(insertedRows[0].is_preorder).toBe(false);
    expect(revalidatePathMock).toHaveBeenCalledWith("/transactions");
    expect(revalidatePathMock).toHaveBeenCalledWith("/dashboard");
  });

  it("createOrder persists is_preorder for normal orders and forces false on fake orders", async () => {
    requireProfileMock.mockResolvedValue({
      id: "u-kasir",
      role: "kasir",
      outlet_id: OUTLET_KASIR,
    });
    const insertMock = vi.fn(async () => ({ error: null }));
    fromMock.mockImplementation((table: string) => {
      if (table === "product_variants") {
        return {
          select: () => ({
            in: async () => ({
              data: [{ id: VARIANT_1, hpp: 12000 }],
              error: null,
            }),
          }),
        };
      }
      if (table === "transactions") return { insert: insertMock };
      throw new Error(`Unexpected table ${table}`);
    });

    const { createOrder } = await import("./actions");
    await createOrder({
      outlet_id: OUTLET_KASIR,
      food_merchant_id: MERCHANT_ID,
      transaction_date: "2026-12-29T10:00",
      deduction_fee: 0,
      is_preorder: true,
      items: [{ product_variant_id: VARIANT_1, qty: 10, initial_price: 25000 }],
    });
    const poRows = (insertMock.mock.calls as unknown[][])[0][0] as Array<
      Record<string, unknown>
    >;
    expect(poRows[0].is_preorder).toBe(true);

    await createOrder({
      outlet_id: OUTLET_KASIR,
      food_merchant_id: MERCHANT_ID,
      transaction_date: "2026-12-29T10:00",
      deduction_fee: 0,
      is_fake: true,
      is_preorder: true,
      company_expense: 250000,
      items: [{ product_variant_id: VARIANT_1, qty: 10, initial_price: 25000 }],
    });
    const fakeRows = (insertMock.mock.calls as unknown[][])[1][0] as Array<
      Record<string, unknown>
    >;
    expect(fakeRows[0].is_preorder).toBe(false);
  });

  it("updateOrder rejects deduction_fee > gross and missing orders", async () => {
    requireProfileMock.mockResolvedValue({
      id: "u-1",
      role: "super_admin",
      outlet_id: null,
    });
    const { updateOrder } = await import("./actions");

    const invalidFeeRes = await updateOrder({
      order_id: ORDER_ID,
      outlet_id: OUTLET_ADMIN,
      food_merchant_id: MERCHANT_ID,
      transaction_date: "2026-12-29T10:00",
      deduction_fee: 999999,
      items: [{ product_variant_id: VARIANT_1, qty: 1, initial_price: 25000 }],
    });
    expect(invalidFeeRes).toEqual({
      error: "Potongan/komisi tidak boleh melebihi total omset",
    });

    fromMock.mockImplementation((table: string) => {
      if (table === "transactions") {
        return {
          select: () => ({
            eq: async () => ({ data: [], error: null }),
          }),
        };
      }
      return {
        select: () => ({
          in: async () => ({ data: [], error: null }),
        }),
      };
    });

    const missingRes = await updateOrder({
      order_id: ORDER_ID,
      outlet_id: OUTLET_ADMIN,
      food_merchant_id: MERCHANT_ID,
      transaction_date: "2026-12-29T10:00",
      deduction_fee: 5000,
      items: [{ product_variant_id: VARIANT_1, qty: 1, initial_price: 25000 }],
    });
    expect(missingRes).toEqual({ error: "Transaksi tidak ditemukan" });
  });

  it("deleteOrder rejects invalid UUID", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "u-1",
      role: "super_admin",
      outlet_id: null,
    });
    const { deleteOrder } = await import("./actions");
    expect(await deleteOrder("bad-id")).toEqual({
      error: "ID transaksi tidak valid",
    });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("deleteOrder voids linked online order stock and syncOnlineOrderStockAction triggers RPC", async () => {
    requireProfileMock.mockResolvedValue({
      id: "u-1",
      role: "super_admin",
      outlet_id: null,
    });
    fromMock.mockImplementation((table: string) => {
      if (table === "transactions") {
        return {
          delete: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });
    rpcMock.mockResolvedValueOnce({ data: null, error: null });

    const { deleteOrder, syncOnlineOrderStockAction } = await import("./actions");
    const delRes = await deleteOrder(ORDER_ID);
    expect(delRes).toEqual({ ok: true });
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_void_online_order_stock", {
      p_order_id: ORDER_ID,
      p_reason: "Transaksi online dihapus",
    });

    rpcMock.mockResolvedValueOnce({
      data: { status: "pending_stock", missing_items: [{ sku: "SO", needed: 2, available: 0 }] },
      error: null,
    });
    const syncRes = await syncOnlineOrderStockAction(ORDER_ID);
    expect(syncRes.ok).toBe(true);
    expect(syncRes.stockSync?.status).toBe("pending_stock");
  });

  it("skips inventory RPCs, forces is_preorder false, and blocks manual sync when flag is off", async () => {
    isInvEnabledMock.mockResolvedValue(false);
    checkInvAccessMock.mockResolvedValue("Fitur inventaris belum diaktifkan.");
    requireProfileMock.mockResolvedValue({
      id: "u-kasir",
      role: "kasir",
      outlet_id: OUTLET_KASIR,
      location_type: "outlet",
    });

    const insertedRows: Array<Record<string, unknown>> = [];
    const updatedRows: Array<Record<string, unknown>> = [];
    fromMock.mockImplementation((table: string) => {
      if (table === "product_variants") {
        return {
          select: () => ({
            in: async () => ({
              data: [{ id: VARIANT_1, hpp: 12000 }],
              error: null,
            }),
          }),
        };
      }
      if (table === "transactions") {
        return {
          insert: async (rows: Array<Record<string, unknown>>) => {
            insertedRows.push(...rows);
            return { error: null };
          },
          select: () => ({
            eq: async () => ({
              data: [{ id: "66666666-6666-4666-8666-666666666666" }],
              error: null,
            }),
          }),
          update: (row: Record<string, unknown>) => ({
            eq: async () => {
              updatedRows.push(row);
              return { error: null };
            },
          }),
          delete: () => ({
            eq: async () => ({ error: null }),
            in: async () => ({ error: null }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const { createOrder, updateOrder, deleteOrder, syncOnlineOrderStockAction } =
      await import("./actions");

    const createRes = await createOrder({
      outlet_id: OUTLET_KASIR,
      food_merchant_id: MERCHANT_ID,
      transaction_date: "2026-12-29T10:00",
      deduction_fee: 0,
      is_preorder: true,
      items: [{ product_variant_id: VARIANT_1, qty: 1, initial_price: 25000 }],
    });
    expect(createRes).toMatchObject({ ok: true });
    expect("stockSync" in createRes).toBe(false);
    expect(insertedRows[0].is_preorder).toBe(false);

    const updateRes = await updateOrder({
      order_id: ORDER_ID,
      outlet_id: OUTLET_KASIR,
      food_merchant_id: MERCHANT_ID,
      transaction_date: "2026-12-29T10:00",
      deduction_fee: 0,
      is_preorder: true,
      items: [
        {
          id: "66666666-6666-4666-8666-666666666666",
          product_variant_id: VARIANT_1,
          qty: 1,
          initial_price: 25000,
        },
      ],
    });
    expect(updateRes).toMatchObject({ ok: true });
    expect(updatedRows).toHaveLength(1);
    expect("is_preorder" in updatedRows[0]).toBe(false);

    const delRes = await deleteOrder(ORDER_ID);
    expect(delRes).toEqual({ ok: true });
    expect(rpcMock).not.toHaveBeenCalled();

    const syncRes = await syncOnlineOrderStockAction(ORDER_ID);
    expect(syncRes).toEqual({ error: "Fitur inventaris belum diaktifkan." });
  });
});
