import { describe, expect, it } from "vitest";
import {
  getTransferStatusClass,
  parseTransferBox,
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
});
