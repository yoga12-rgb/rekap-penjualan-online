import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const revalidatePathMock = vi.fn();
const rpcMock = vi.fn(async () => ({ data: "tr-new-id", error: null }));
const inMock = vi.fn(async () => ({
  data: [{ id: "33333333-3333-4333-8333-333333333333" }],
  error: null,
}));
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
        eq: (col: string) =>
          col === "id"
            ? {
                maybeSingle: async () => ({
                  data: { to_location_id: TO_ID },
                  error: null,
                }),
              }
            : {
                in: inMock,
              },
      }),
    }),
  })),
}));

const FROM_ID = "11111111-1111-4111-8111-111111111111";
const TO_ID = "22222222-2222-4222-8222-222222222222";
const BATCH_ID = "33333333-3333-4333-8333-333333333333";
const TRANSFER_ID = "44444444-4444-4444-8444-444444444444";
const ITEM_ID = "55555555-5555-4555-8555-555555555555";

describe("inventory/transfers/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkAccessMock.mockResolvedValue(null);
    requireProfileMock.mockResolvedValue({
      id: "u-kasir",
      role: "kasir",
      outlet_id: FROM_ID,
    });
  });

  it("blocks one_way mode for non-admin and same source/destination", async () => {
    const { createTransferAction } = await import("./actions");

    const oneWayRes = await createTransferAction({
      from_location_id: FROM_ID,
      to_location_id: TO_ID,
      mode: "one_way",
      items: [{ source_batch_id: BATCH_ID, quantity: 3 }],
    });
    expect("error" in oneWayRes).toBe(true);
    expect(rpcMock).not.toHaveBeenCalled();

    const sameLocRes = await createTransferAction({
      from_location_id: FROM_ID,
      to_location_id: FROM_ID,
      mode: "two_way",
      items: [{ source_batch_id: BATCH_ID, quantity: 3 }],
    });
    expect("error" in sameLocRes).toBe(true);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("creates, ships, confirms (partial), cancels, and rejects via RPC", async () => {
    const {
      bulkShipTransfersAction,
      cancelTransferAction,
      confirmTransferAction,
      createTransferAction,
      rejectTransferAction,
      shipTransferAction,
      updateTransferShippingAction,
    } = await import("./actions");

    const createRes = await createTransferAction({
      from_location_id: FROM_ID,
      to_location_id: TO_ID,
      mode: "two_way",
      notes: "Kirim pagi",
      items: [{ source_batch_id: BATCH_ID, quantity: 5 }],
    });
    expect(createRes).toEqual({ ok: true, transferId: "tr-new-id" });
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_create_transfer", {
      p_from_location_id: FROM_ID,
      p_to_location_id: TO_ID,
      p_mode: "two_way",
      p_notes: "Kirim pagi",
      p_items: [{ source_batch_id: BATCH_ID, quantity: 5 }],
    });

    await shipTransferAction(TRANSFER_ID, "Budi", "morning", "third_party", 35000);
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_ship_transfer", {
      p_transfer_id: TRANSFER_ID,
      p_courier_name: "Budi",
      p_delivery_session: "morning",
      p_delivery_method: "third_party",
      p_shipping_cost: 35000,
    });

    await bulkShipTransfersAction({
      transfer_ids: [TRANSFER_ID],
      courier_name: "Andi",
      delivery_session: "afternoon",
      delivery_method: "internal_ops",
      shipping_cost: 0,
    });
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_ship_transfers_bulk", {
      p_transfer_ids: [TRANSFER_ID],
      p_courier_name: "Andi",
      p_delivery_session: "afternoon",
      p_delivery_method: "internal_ops",
      p_shipping_cost: 0,
    });

    await updateTransferShippingAction({
      transfer_id: TRANSFER_ID,
      delivery_method: "third_party",
      courier_name: "Lalamove",
      delivery_session: "afternoon",
      shipping_cost: 42000,
    });
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_update_transfer_shipping", {
      p_transfer_id: TRANSFER_ID,
      p_delivery_method: "third_party",
      p_courier_name: "Lalamove",
      p_delivery_session: "afternoon",
      p_shipping_cost: 42000,
    });

    await confirmTransferAction(TRANSFER_ID, [
      { item_id: ITEM_ID, received_qty: 4, loss_reason: "Rusak 1" },
    ]);
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_confirm_transfer", {
      p_transfer_id: TRANSFER_ID,
      p_items: [{ item_id: ITEM_ID, received_qty: 4, loss_reason: "Rusak 1" }],
    });
    expect(rpcMock).toHaveBeenCalledWith(
      "fn_inv_sync_pending_online_orders_for_outlet",
      { p_outlet_id: TO_ID },
    );

    await cancelTransferAction(TRANSFER_ID);
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_cancel_transfer", {
      p_transfer_id: TRANSFER_ID,
    });

    await rejectTransferAction(TRANSFER_ID, "Salah kirim");
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_reject_transfer", {
      p_transfer_id: TRANSFER_ID,
      p_reason: "Salah kirim",
    });
  });
});
