import { describe, expect, it } from "vitest";
import { buildMatrixCsv, computeMatrixTotals, type InvMatrixRow } from "./matrixUtils";

describe("inventory/matrix/matrixUtils", () => {
  const sampleRow: InvMatrixRow = {
    product_id: "p-1",
    sku: "SO-1",
    product_name: "=FORMULA_TEST",
    unit: "box",
    is_perishable: true,
    location_id: "l-1",
    location_code: "SWG",
    location_name: "Sawangan",
    opening: 10,
    produced_in: 5,
    entered_in: 0,
    transfer_in: 2,
    transfer_out: 1,
    sold: 6,
    expired_out: 1,
    damage_out: 0,
    adjustment_in: 1,
    adjustment_out: 1,
    closing: 9,
    compliment_out: 0,
    tester_out: 0,
    transfer_loss: 1,
  };

  it("computes matrix totals cleanly", () => {
    const totals = computeMatrixTotals([sampleRow]);
    expect(totals).toEqual({
      opening: 10,
      inbound: 6,
      transferIn: 2,
      transferOut: 1,
      transferLoss: 1,
      sold: 6,
      disposal: 1,
      adjustmentOut: 1,
      closing: 9,
    });
  });

  it("sanitizes CSV formula injection cells and includes UTF-8 BOM", () => {
    const csv = buildMatrixCsv([sampleRow], "2027-01-01");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=FORMULA_TEST");
    expect(csv).toContain("SWG - Sawangan");
  });
});
