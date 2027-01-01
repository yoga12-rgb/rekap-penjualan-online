import { describe, expect, it } from "vitest";
import {
  computeExpiringBatchAlerts,
  computeLowStockAlerts,
  computeRebalancingSuggestions,
  computeExpiryWibLocal,
  formatHoursLeftLabel,
  formatShelfLifeLabel,
  getBatchExpiryStatus,
  hoursUntilIso,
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

  it("computes hours left and formats urgency labels", () => {
    const now = Date.parse("2027-01-01T00:00:00.000Z");
    expect(hoursUntilIso("2026-12-31T23:00:00.000Z", now)).toBe(-1);
    expect(formatHoursLeftLabel(-1)).toBe("Sudah expired");
    expect(formatHoursLeftLabel(0.5)).toBe("< 1 jam lagi");
    expect(formatHoursLeftLabel(12)).toBe("Sisa 12 jam");
    expect(formatHoursLeftLabel(72)).toBe("Sisa 3 hari");
  });

  it("computes expiring batch alerts sorted by urgency and excludes inactive/non-perishable", () => {
    const now = Date.parse("2027-01-01T00:00:00.000Z");
    const products = new Map([
      [
        "p-per",
        {
          id: "p-per",
          sku: "SO-1",
          name: "Soes Mini",
          unit: "box",
          is_perishable: true,
          is_active: true,
          expiry_warning_hours: 24,
          expiry_discount_percent: 20,
        },
      ],
      [
        "p-non",
        {
          id: "p-non",
          sku: "NP-1",
          name: "Goodie Bag",
          unit: "pcs",
          is_perishable: false,
          is_active: true,
          expiry_warning_hours: 24,
          expiry_discount_percent: 0,
        },
      ],
    ]);
    const locations = new Map([
      ["l-1", { id: "l-1", code: "SWG", name: "Sawangan", is_active: true }],
      ["l-off", { id: "l-off", code: "OFF", name: "Tutup", is_active: false }],
    ]);

    const alerts = computeExpiringBatchAlerts(
      [
        { id: "b-warn", product_id: "p-per", location_id: "l-1", remaining_qty: 4, expires_at: "2027-01-01T10:00:00.000Z" },
        { id: "b-exp", product_id: "p-per", location_id: "l-1", remaining_qty: 2, expires_at: "2026-12-31T22:00:00.000Z" },
        { id: "b-ok", product_id: "p-per", location_id: "l-1", remaining_qty: 8, expires_at: "2027-01-05T00:00:00.000Z" },
        { id: "b-non", product_id: "p-non", location_id: "l-1", remaining_qty: 8, expires_at: "2026-12-31T22:00:00.000Z" },
        { id: "b-off", product_id: "p-per", location_id: "l-off", remaining_qty: 3, expires_at: "2026-12-31T22:00:00.000Z" },
      ],
      products,
      locations,
      now,
    );

    expect(alerts.map((a) => a.batchId)).toEqual(["b-exp", "b-warn"]);
    expect(alerts[0].locationLabel).toBe("SWG · Sawangan");
    expect(alerts[1].discountPercent).toBe(20);
  });

  it("includes zero-stock locations when computing low stock alerts", () => {
    const alerts = computeLowStockAlerts(
      [{ product_id: "p-1", location_id: "l-1", total_qty: 3 }],
      [
        { id: "p-1", sku: "SKU1", name: "Produk A", unit: "box", min_stock: 5, is_active: true },
        { id: "p-2", sku: "SKU2", name: "Produk Tanpa Min", unit: "box", min_stock: 0, is_active: true },
      ],
      [
        { id: "l-1", code: "SWG", name: "Sawangan" },
        { id: "l-2", code: "CPT", name: "Ciputat" },
      ],
    );

    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toMatchObject({ locationId: "l-2", qty: 0, minStock: 5 });
    expect(alerts[1]).toMatchObject({ locationId: "l-1", qty: 3, minStock: 5 });
  });

  it("computes rebalancing suggestions prioritizing expiring donors and zero-stock deficits while excluding central kitchen", () => {
    const now = Date.parse("2027-01-01T00:00:00.000Z");
    const productsById = new Map([
      [
        "p-1",
        {
          id: "p-1",
          sku: "SO",
          name: "Soes Original",
          unit: "box",
          min_stock: 2,
          is_active: true,
          is_perishable: true,
        },
      ],
      [
        "p-off",
        {
          id: "p-off",
          sku: "OFF",
          name: "Nonaktif",
          unit: "box",
          min_stock: 2,
          is_active: false,
          is_perishable: true,
        },
      ],
    ]);
    const outlets = [
      { id: "pro", code: "PRO", name: "Produksi", location_type: "central_kitchen" as const, is_active: true },
      { id: "l-exp", code: "SWG", name: "Sawangan", location_type: "outlet" as const, is_active: true },
      { id: "l-big", code: "DGO", name: "Dago", location_type: "outlet" as const, is_active: true },
      { id: "l-zero", code: "CPT", name: "Ciputat", location_type: "outlet" as const, is_active: true },
      { id: "l-low", code: "CLD", name: "Ciledug", location_type: "outlet" as const, is_active: true },
      { id: "l-off", code: "OFF", name: "Tutup", location_type: "outlet" as const, is_active: false },
    ];

    const suggestions = computeRebalancingSuggestions(
      [
        { product_id: "p-1", location_id: "pro", total_qty: 100 },
        { product_id: "p-1", location_id: "l-exp", total_qty: 4 },
        { product_id: "p-1", location_id: "l-big", total_qty: 12 },
        { product_id: "p-1", location_id: "l-zero", total_qty: 0 },
        { product_id: "p-1", location_id: "l-low", total_qty: 2 },
        { product_id: "p-off", location_id: "l-big", total_qty: 20 },
      ],
      [
        {
          product_id: "p-1",
          location_id: "l-exp",
          remaining_qty: 3,
          expires_at: "2027-01-01T18:00:00.000Z",
        },
        {
          product_id: "p-1",
          location_id: "pro",
          remaining_qty: 50,
          expires_at: "2027-01-01T12:00:00.000Z",
        },
      ],
      productsById,
      outlets,
      now,
      36,
    );

    expect(suggestions.length).toBeGreaterThanOrEqual(2);
    // Donor dengan batch hampir expired (SWG) diprioritaskan di atas DGO walau stok lebih kecil
    expect(suggestions[0]).toMatchObject({
      productId: "p-1",
      fromLocationId: "l-exp",
      fromExpiringSoon: true,
      toLocationId: "l-zero",
      toQty: 0,
      suggestedQty: 2,
    });
    expect(suggestions[1]).toMatchObject({
      productId: "p-1",
      fromLocationId: "l-exp",
      toLocationId: "l-low",
      toQty: 2,
    });
    expect(suggestions.every((s) => s.fromLocationId !== "pro" && s.toLocationId !== "pro")).toBe(true);
    expect(suggestions.every((s) => s.fromLocationId !== "l-off" && s.toLocationId !== "l-off")).toBe(true);
    expect(suggestions[0].estSavedValueRp).toBeUndefined();

    const valued = computeRebalancingSuggestions(
      [
        { product_id: "p-1", location_id: "l-exp", total_qty: 4 },
        { product_id: "p-1", location_id: "l-zero", total_qty: 0 },
      ],
      [
        {
          product_id: "p-1",
          location_id: "l-exp",
          remaining_qty: 3,
          expires_at: "2027-01-01T18:00:00.000Z",
        },
      ],
      productsById,
      outlets,
      now,
      36,
      new Map([["p-1", 18000]]),
    );
    expect(valued[0].estSavedValueRp).toBe(36000);
  });
});
