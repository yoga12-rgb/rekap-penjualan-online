import { describe, expect, it } from "vitest";
import {
  buildSalePayloadFromCart,
  canVoidSale,
  getRecommendedClearanceDiscount,
  partitionProductBatches,
  validateCartAgainstStock,
} from "./salesUtils";

describe("inventory/sales/salesUtils", () => {
  it("partitions sellable vs expired batches and sorts sellable by FEFO", () => {
    const now = Date.parse("2027-01-01T00:00:00.000Z");
    const result = partitionProductBatches(
      [
        { id: "b-later", product_id: "p1", location_id: "l1", produced_at: "2027-01-01T00:00:00.000Z", expires_at: "2027-01-05T00:00:00.000Z", initial_qty: 10, remaining_qty: 6, notes: null },
        { id: "b-exp", product_id: "p1", location_id: "l1", produced_at: "2026-12-28T00:00:00.000Z", expires_at: "2026-12-31T23:00:00.000Z", initial_qty: 5, remaining_qty: 2, notes: null },
        { id: "b-soon", product_id: "p1", location_id: "l1", produced_at: "2026-12-31T00:00:00.000Z", expires_at: "2027-01-02T00:00:00.000Z", initial_qty: 8, remaining_qty: 4, notes: null },
        { id: "b-none", product_id: "p1", location_id: "l1", produced_at: "2026-12-30T00:00:00.000Z", expires_at: null, initial_qty: 5, remaining_qty: 3, notes: null },
      ],
      now,
    );

    expect(result.sellableBatches.map((b) => b.id)).toEqual([
      "b-soon",
      "b-later",
      "b-none",
    ]);
    expect(result.expiredBatches.map((b) => b.id)).toEqual(["b-exp"]);
    expect(result.sellableQty).toBe(13);
    expect(result.expiredQty).toBe(2);
    expect(result.nearestExpiringBatch?.id).toBe("b-soon");
  });

  it("builds RPC payload and validates cart against sellable stock and batch limits", () => {
    const cart = [
      {
        product_id: "p1",
        splits: [
          { batch_id: "b1", quantity: 3 },
          { batch_id: null, quantity: 2 },
        ],
      },
    ];
    expect(buildSalePayloadFromCart(cart)).toEqual([
      { product_id: "p1", quantity: 3, override_batch_id: "b1" },
      { product_id: "p1", quantity: 2, override_batch_id: null },
    ]);

    expect(
      validateCartAgainstStock(
        cart,
        new Map([["p1", 5]]),
        new Map([["b1", 3]]),
      ),
    ).toBeNull();

    expect(
      validateCartAgainstStock(
        cart,
        new Map([["p1", 4]]),
        new Map([["b1", 3]]),
      ),
    ).toContain("tidak mencukupi");

    expect(
      validateCartAgainstStock(
        cart,
        new Map([["p1", 10]]),
        new Map([["b1", 2]]),
      ),
    ).toContain("sisa batch");
  });

  it("enforces void permissions accurately for admin and kasir", () => {
    const sale = {
      created_by: "u-kasir",
      location_id: "loc-1",
      occurred_at: "2027-01-01T02:00:00.000Z", // 09:00 WIB
      voided_at: null,
    };

    expect(
      canVoidSale(sale, {
        userId: "u-admin",
        isAdmin: true,
        myOutletId: null,
        todayWibKey: "2027-01-05",
      }),
    ).toBe(true);

    expect(
      canVoidSale(sale, {
        userId: "u-kasir",
        isAdmin: false,
        myOutletId: "loc-1",
        todayWibKey: "2027-01-01",
      }),
    ).toBe(true);

    expect(
      canVoidSale(sale, {
        userId: "u-kasir",
        isAdmin: false,
        myOutletId: "loc-1",
        todayWibKey: "2027-01-02",
      }),
    ).toBe(false);

    expect(
      canVoidSale(sale, {
        userId: "u-other",
        isAdmin: false,
        myOutletId: "loc-1",
        todayWibKey: "2027-01-01",
      }),
    ).toBe(false);

    expect(
      canVoidSale(
        { ...sale, voided_at: "2027-01-01T03:00:00.000Z" },
        {
          userId: "u-admin",
          isAdmin: true,
          myOutletId: null,
          todayWibKey: "2027-01-01",
        },
      ),
    ).toBe(false);
  });

  it("recommends the highest expiry discount percent among items in cart", () => {
    const products = new Map([
      ["p1", { expiry_discount_percent: 20 }],
      ["p2", { expiry_discount_percent: 35 }],
      ["p3", { expiry_discount_percent: 0 }],
    ]);
    expect(
      getRecommendedClearanceDiscount(
        [
          { product_id: "p1", splits: [{ batch_id: null, quantity: 1 }] },
          { product_id: "p2", splits: [{ batch_id: null, quantity: 2 }] },
        ],
        products,
      ),
    ).toBe(35);
    expect(
      getRecommendedClearanceDiscount(
        [{ product_id: "p3", splits: [{ batch_id: null, quantity: 1 }] }],
        products,
      ),
    ).toBe(0);
    expect(getRecommendedClearanceDiscount([], products)).toBe(0);
  });
});
