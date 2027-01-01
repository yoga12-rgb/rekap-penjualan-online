import { describe, expect, it } from "vitest";
import {
  buildCourierPackingListText,
  buildFefoTransferDraftForProduct,
  formatTransitDurationHours,
  getTransferStatusClass,
  isBatchExpired,
  isDelayedInTransit,
  parseTransferBox,
  splitShippingCostEqually,
  validatePartialReceiveItems,
} from "./transferUtils";

describe("inventory/transfers/transferUtils", () => {
  it("normalizes transfer box parameter based on role and outlet assignment", () => {
    expect(parseTransferBox("", true, false)).toBe("incoming");
    expect(parseTransferBox("", true, true)).toBe("all");
    expect(parseTransferBox("incoming", false, true)).toBe("all");
    expect(parseTransferBox("outgoing", true, false)).toBe("outgoing");
    expect(parseTransferBox("invalid", true, false)).toBe("incoming");
  });

  it("validates partial receive items and requires reason on transit loss", () => {
    const items = [
      { id: "i-1", quantity: 10, productName: "Soes Mini" },
      { id: "i-2", quantity: 5, productName: "Brownies" },
    ];

    const full = validatePartialReceiveItems(items, {
      "i-1": { receivedQty: "10", lossReason: "" },
      "i-2": { receivedQty: "5", lossReason: "" },
    });
    expect(full.error).toBeNull();
    expect(full.totalReceived).toBe(15);
    expect(full.totalLoss).toBe(0);

    const missingReason = validatePartialReceiveItems(items, {
      "i-1": { receivedQty: "8", lossReason: "" },
      "i-2": { receivedQty: "5", lossReason: "" },
    });
    expect(missingReason.error).toContain("Alasan susut wajib");

    const partial = validatePartialReceiveItems(items, {
      "i-1": { receivedQty: "8", lossReason: "Penyok di motor" },
      "i-2": { receivedQty: "5", lossReason: "" },
    });
    expect(partial.error).toBeNull();
    expect(partial.totalReceived).toBe(13);
    expect(partial.totalLoss).toBe(2);
    expect(partial.payload[0]).toEqual({
      item_id: "i-1",
      received_qty: 8,
      loss_reason: "Penyok di motor",
    });

    const overQty = validatePartialReceiveItems(items, {
      "i-1": { receivedQty: "11", lossReason: "" },
      "i-2": { receivedQty: "5", lossReason: "" },
    });
    expect(overQty.error).toContain("antara 0 dan 10");
  });

  it("maps status styles safely", () => {
    expect(getTransferStatusClass("pending").dotClass).toContain("amber");
    expect(getTransferStatusClass("received").dotClass).toContain("emerald");
    expect(getTransferStatusClass("rejected").dotClass).toContain("red");
  });

  it("detects delayed in-transit transfers and formats courier packing list", () => {
    const nowMs = Date.parse("2027-01-01T10:00:00Z");
    const fourHoursAgo = "2027-01-01T06:00:00Z";
    const oneHourAgo = "2027-01-01T09:00:00Z";

    expect(isDelayedInTransit("in_transit", fourHoursAgo, nowMs, 3)).toBe(true);
    expect(isDelayedInTransit("in_transit", oneHourAgo, nowMs, 3)).toBe(false);
    expect(isDelayedInTransit("pending", fourHoursAgo, nowMs, 3)).toBe(false);
    expect(formatTransitDurationHours(fourHoursAgo, nowMs)).toBe("4 jam");

    const text = buildCourierPackingListText({
      courierName: "Budi",
      deliverySession: "morning",
      deliveryMethod: "third_party",
      shippingCost: 45000,
      transfers: [
        {
          code: "TR-PRO-SWG-1",
          toLabel: "SWG · Sawangan",
          items: [
            { productId: "p1", sku: "SO", productName: "Sapi Ori", unit: "box", quantity: 8 },
          ],
        },
        {
          code: "TR-PRO-CPT-1",
          toLabel: "CPT · Ciputat",
          items: [
            { productId: "p1", sku: "SO", productName: "Sapi Ori", unit: "box", quantity: 4 },
          ],
        },
      ],
    });
    expect(text).toContain("Metode: Jasa Kirim");
    expect(text).toContain("Kurir: *Budi*");
    expect(text).toContain("Sesi: Sesi Pagi");
    expect(text).toContain("Ongkir: Rp 45.000");
    expect(text).toContain("- SO Sapi Ori: *12 box*");
    expect(text).toContain("*SWG · Sawangan* (TR-PRO-SWG-1)");
  });

  it("splits bulk shipping cost accurately with remainder on first transfer", () => {
    expect(splitShippingCostEqually(100000, 3)).toEqual([33334, 33333, 33333]);
    expect(splitShippingCostEqually(0, 3)).toEqual([0, 0, 0]);
    expect(splitShippingCostEqually(50000, 0)).toEqual([]);
  });

  it("detects expired batches and builds FEFO transfer drafts skipping expired stock", () => {
    const nowMs = Date.parse("2027-01-01T10:00:00Z");
    expect(isBatchExpired("2027-01-01T09:59:59Z", nowMs)).toBe(true);
    expect(isBatchExpired("2027-01-01T10:00:00Z", nowMs)).toBe(true);
    expect(isBatchExpired("2027-01-01T12:00:00Z", nowMs)).toBe(false);
    expect(isBatchExpired(null, nowMs)).toBe(false);

    const draft = buildFefoTransferDraftForProduct(
      [
        {
          id: "b-exp",
          location_id: "loc-1",
          product_id: "p-1",
          remaining_qty: 10,
          produced_at: "2026-12-30T00:00:00Z",
          expires_at: "2027-01-01T08:00:00Z",
        },
        {
          id: "b-late",
          location_id: "loc-1",
          product_id: "p-1",
          remaining_qty: 5,
          produced_at: "2027-01-01T01:00:00Z",
          expires_at: "2027-01-03T00:00:00Z",
        },
        {
          id: "b-soon",
          location_id: "loc-1",
          product_id: "p-1",
          remaining_qty: 2,
          produced_at: "2026-12-31T01:00:00Z",
          expires_at: "2027-01-02T00:00:00Z",
        },
      ],
      "loc-1",
      "p-1",
      4,
      nowMs,
    );
    expect(draft).toEqual([
      { source_batch_id: "b-soon", quantity: 2 },
      { source_batch_id: "b-late", quantity: 2 },
    ]);
  });
});
