import { describe, expect, it } from "vitest";
import { buildEodWhatsAppText, formatEodDateLong } from "./eodUtils";

describe("inventory/eod/eodUtils", () => {
  it("formats WIB long date in Indonesian", () => {
    expect(formatEodDateLong("2027-01-01")).toBe("1 Januari 2027");
  });

  it("builds formatted WhatsApp text sorted by sort_order with optional transfer section", () => {
    const sortMap = new Map([
      ["p-b", 1],
      ["p-a", 2],
    ]);
    const report = {
      sold: [
        { product_id: "p-a", sku: "A", name: "Abon Sapi", unit: "box", quantity: 2 },
        { product_id: "p-b", sku: "B", name: "Abon Ayam", unit: "box", quantity: 5 },
      ],
      disposal: {
        expired: [
          { product_id: "p-a", sku: "A", name: "Abon Sapi", unit: "box", quantity: 1 },
        ],
      },
      stock_now: [
        {
          product_id: "p-b",
          sku: "B",
          name: "Abon Ayam",
          unit: "box",
          total: 10,
          batches: [{ date: "2027-01-01", qty: 10 }],
        },
      ],
    };
    const transfers = [
      {
        code: "TR-PRO-SWG-1-2027-01-01",
        product_id: "p-b",
        product_name: "Abon Ayam",
        quantity: 6,
        unit: "box",
        from_name: "Produksi",
        to_name: "Sawangan",
        status: "received",
      },
    ];

    const withTransfer = buildEodWhatsAppText({
      outletName: "Sawangan",
      dateKey: "2027-01-01",
      report,
      transfers,
      includeTransfers: true,
      productSortMap: sortMap,
    });

    expect(withTransfer).toContain("Laporan Stock Abon Gulung Outlet Sawangan");
    expect(withTransfer.indexOf("Abon Ayam")).toBeLessThan(
      withTransfer.indexOf("Abon Sapi"),
    );
    expect(withTransfer).toContain("Total : (7 box)");
    expect(withTransfer).toContain("Disposal :");
    expect(withTransfer).toContain("Transfer stock :");

    const withoutTransfer = buildEodWhatsAppText({
      outletName: "Sawangan",
      dateKey: "2027-01-01",
      report,
      transfers,
      includeTransfers: false,
      productSortMap: sortMap,
    });
    expect(withoutTransfer).not.toContain("Transfer stock :");
  });

  it("handles empty report gracefully", () => {
    const emptyText = buildEodWhatsAppText({
      outletName: "Ciputat",
      dateKey: "2027-01-01",
      report: { sold: [], disposal: {}, stock_now: [] },
      transfers: [],
      includeTransfers: true,
      productSortMap: new Map(),
    });
    expect(emptyText).toContain("Tidak ada transaksi.");
    expect(emptyText).toContain("Stok kosong.");
    expect(emptyText).toContain("Total : (0 pcs)");
  });
});
