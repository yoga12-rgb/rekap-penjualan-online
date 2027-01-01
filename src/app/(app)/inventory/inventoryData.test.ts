import { describe, expect, it } from "vitest";
import {
  computeExpiryWibLocal,
  formatShelfLifeLabel,
  getBatchExpiryStatus,
  isLowStock,
  normalizeSkuOrCode,
  parseWibDateTimeToIso,
  validateInitialStockRows,
} from "./inventoryData";

describe("inventoryData", () => {
  it("normalizes SKU/code safely", () => {
    expect(normalizeSkuOrCode("  so-mini ")).toBe("SO-MINI");
  });

  it("parses WIB date/datetime deterministically and computes expiry in WIB", () => {
    expect(parseWibDateTimeToIso("2027-01-01")).toBe("2026-12-31T17:00:00.000Z");
    expect(parseWibDateTimeToIso("2027-01-01T07:30")).toBe(
      "2027-01-01T00:30:00.000Z",
    );
    expect(parseWibDateTimeToIso("invalid")).toBeNull();

    expect(computeExpiryWibLocal("2027-01-01", 72)).toBe("2027-01-04T00:00");
    expect(computeExpiryWibLocal("2027-01-01T07:30", 24)).toBe(
      "2027-01-02T07:30",
    );
    expect(computeExpiryWibLocal("2027-01-01", 0)).toBe("");
  });

  it("computes batch expiry status and low stock indicator", () => {
    const now = Date.parse("2027-01-01T00:00:00.000Z");
    expect(getBatchExpiryStatus(null, 24, now)).toBe("none");
    expect(getBatchExpiryStatus("2026-12-31T23:59:59.000Z", 24, now)).toBe(
      "expired",
    );
    expect(getBatchExpiryStatus("2027-01-01T12:00:00.000Z", 24, now)).toBe(
      "warning",
    );
    expect(getBatchExpiryStatus("2027-01-03T00:00:00.000Z", 24, now)).toBe("ok");

    expect(isLowStock(5, 0)).toBe(false);
    expect(isLowStock(5, 5)).toBe(true);
    expect(isLowStock(6, 5)).toBe(false);
  });

  it("validates initial stock rows for perishable and non-perishable items", () => {
    const products = new Map([
      ["p-per", { is_perishable: true, default_shelf_life_hours: 72 }],
      ["p-non", { is_perishable: false, default_shelf_life_hours: null }],
    ]);

    const errors = validateInitialStockRows(
      [
        {
          location_id: "loc-1",
          product_id: "p-per",
          quantity: "10",
          produced_at: "2027-01-01",
          expires_at: "2027-01-04T00:00",
          notes: "",
        },
        {
          location_id: "loc-1",
          product_id: "p-per",
          quantity: "5",
          produced_at: "2027-01-02",
          expires_at: "2027-01-01T00:00",
          notes: "",
        },
        {
          location_id: "loc-1",
          product_id: "p-non",
          quantity: "2.5",
          produced_at: "",
          expires_at: "",
          notes: "",
        },
        {
          location_id: "loc-1",
          product_id: "p-non",
          quantity: "25",
          produced_at: "",
          expires_at: "",
          notes: "Dus awal",
        },
      ],
      products,
    );

    expect(errors).toEqual([
      null,
      "Kedaluwarsa harus setelah tanggal produksi",
      "Qty harus bilangan bulat",
      null,
    ]);
  });

  it("formats shelf life labels cleanly", () => {
    expect(formatShelfLifeLabel(null)).toBe("-");
    expect(formatShelfLifeLabel(12)).toBe("12 jam");
    expect(formatShelfLifeLabel(72)).toBe("3 hari");
    expect(formatShelfLifeLabel(8640)).toBe("12 bln");
  });
});
