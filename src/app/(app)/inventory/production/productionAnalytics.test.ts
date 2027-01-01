import { describe, expect, it } from "vitest";
import { computePlanVsActualRows } from "./productionAnalytics";

describe("productionAnalytics", () => {
  it("computes plan vs actual fulfillment, shipped, and remaining PRO stock totals", () => {
    const res = computePlanVsActualRows(
      [
        { id: "p1", sku: "SO", name: "Sapi Ori", unit: "box", plannedQty: 40 },
        { id: "p2", sku: "SP", name: "Sapi Pedas", unit: "box", plannedQty: 20 },
        { id: "p3", sku: "AO", name: "Ayam Ori", unit: "box", plannedQty: 0 },
      ],
      { p1: 44, p2: 10 },
      { p1: 36, p2: 10 },
      { p1: 8, p2: 0 },
    );

    expect(res.rows).toHaveLength(2);
    expect(res.rows[0].fulfillmentPct).toBe(110);
    expect(res.rows[1].fulfillmentPct).toBe(50);
    expect(res.totals).toEqual({
      planned: 60,
      produced: 54,
      shipped: 46,
      remainingPro: 8,
      fulfillmentPct: 90,
    });
  });
});
