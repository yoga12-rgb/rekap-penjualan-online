import { describe, expect, it } from "vitest";
import { buildOpnameDraftPayload } from "./opnameUtils";

describe("inventory/opname/opnameUtils", () => {
  const products = [
    { id: "p-1", name: "Soes Mini" },
    { id: "p-2", name: "Brownies" },
    { id: "p-3", name: "Lapis" },
  ];

  it("computes changed count, surplus, and deficit accurately", () => {
    const result = buildOpnameDraftPayload(
      products,
      { "p-1": 10, "p-2": 5, "p-3": 3 },
      { "p-1": "12", "p-2": "2", "p-3": "" },
      { "p-1": "  Ketemu di chiller ", "p-2": "", "p-3": "" },
    );

    expect(result.error).toBeNull();
    expect(result.changedCount).toBe(2);
    expect(result.surplusUnits).toBe(2);
    expect(result.deficitUnits).toBe(3);
    expect(result.items).toEqual([
      { product_id: "p-1", physical_qty: 12, notes: "Ketemu di chiller" },
      { product_id: "p-2", physical_qty: 2, notes: null },
    ]);
  });

  it("rejects negative or fractional inputs", () => {
    expect(
      buildOpnameDraftPayload(products, {}, { "p-1": "-1" }, {}).error,
    ).toContain("bilangan bulat >= 0");
    expect(
      buildOpnameDraftPayload(products, {}, { "p-1": "3.5" }, {}).error,
    ).toContain("bilangan bulat >= 0");
  });
});
