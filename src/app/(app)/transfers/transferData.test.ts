import { describe, expect, it } from "vitest";
import {
  TRANSFER_FILE_KIND_LABELS,
  buildBankRecap,
  buildDailyRecap,
  filterTransferProofs,
  getReceiptItemDiscount,
  getShippingDifference,
  getTransferMatch,
  normalizeTransfersTab,
  summarizeTransferProofs,
  transferFileUrl,
  updateReceiptItemRow,
  type TransferProofRecord,
} from "./transferData";

function makeRow(overrides: Partial<TransferProofRecord>): TransferProofRecord {
  return {
    id: "tp-1",
    outlet_id: "o-1",
    bank_account_id: "ba-1",
    order_source: "pos",
    transfer_date: "2026-12-30",
    transfer_time: "10:15",
    transfer_amount: 100000,
    order_amount: 100000,
    shipping_fee: 0,
    actual_shipping_fee: null,
    courier_name: null,
    tracking_number: null,
    sender_name: "Budi",
    sender_bank: "BCA",
    reference_number: "REF-001",
    receipt_number: "STR-001",
    receipt_items: [{ name: "Abon Original", qty: 2, unit_price: 50000, subtotal: 100000 }],
    notes: null,
    status: "pending",
    verification_note: null,
    verified_by: null,
    verified_at: null,
    created_by: "u-1",
    updated_by: null,
    created_at: "2026-12-30T03:15:00Z",
    updated_at: "2026-12-30T03:15:00Z",
    outlets: { name: "Sawangan" },
    transfer_bank_accounts: {
      id: "ba-1",
      label: "BCA Tangsel",
      bank_name: "BCA",
      account_number: "1234567890",
      account_holder: "PT Rajaklana",
    },
    transfer_proof_files: [],
    ...overrides,
  };
}

describe("transferData", () => {
  it("normalizes tabs and restricts accounts tab to super_admin", () => {
    expect(normalizeTransfersTab("list", false)).toBe("list");
    expect(normalizeTransfersTab("recap", false)).toBe("recap");
    expect(normalizeTransfersTab("accounts", false)).toBe("list");
    expect(normalizeTransfersTab("accounts", true)).toBe("accounts");
    expect(normalizeTransfersTab("unknown", true)).toBe("list");
  });

  it("encodes transferFileUrl safely", () => {
    expect(transferFileUrl("abc-123")).toBe("/api/transfers/files/abc-123");
    expect(transferFileUrl("a/b")).toBe("/api/transfers/files/a%2Fb");
  });

  it("computes transfer match states accurately including shipping fee", () => {
    expect(
      getTransferMatch({ transfer_amount: 100000, order_amount: 0, shipping_fee: 0 }),
    ).toEqual({ state: "no_receipt_total", expectedTotal: 0, difference: 0 });

    expect(
      getTransferMatch({ transfer_amount: 120000, order_amount: 100000, shipping_fee: 20000 }),
    ).toEqual({ state: "matched", expectedTotal: 120000, difference: 0 });

    expect(
      getTransferMatch({ transfer_amount: 95000, order_amount: 100000, shipping_fee: 0 }),
    ).toEqual({ state: "underpaid", expectedTotal: 100000, difference: -5000 });

    expect(
      getTransferMatch({ transfer_amount: 115000, order_amount: 100000, shipping_fee: 0 }),
    ).toEqual({ state: "overpaid", expectedTotal: 100000, difference: 15000 });
  });

  it("summarizes transfer proofs and builds daily/bank recaps", () => {
    const rows: TransferProofRecord[] = [
      makeRow({ id: "1", status: "verified", transfer_amount: 120000, order_amount: 100000, shipping_fee: 20000, actual_shipping_fee: 17000, courier_name: "Paxel", tracking_number: "PX-1" }),
      makeRow({ id: "2", status: "pending", transfer_amount: 80000, order_amount: 90000, shipping_fee: 15000, actual_shipping_fee: null, order_source: "whatsapp" }),
      makeRow({ id: "3", status: "issue", outlet_id: "o-2", outlets: { name: "Jombang" }, bank_account_id: "ba-2", transfer_bank_accounts: { id: "ba-2", label: "Mandiri Pusat", bank_name: "Mandiri", account_number: "99990000", account_holder: "PT Rajaklana" }, transfer_amount: 50000, order_amount: 0, shipping_fee: 10000, actual_shipping_fee: 14000 }),
    ];

    expect(summarizeTransferProofs(rows)).toEqual({
      totalCount: 3,
      pendingCount: 1,
      verifiedCount: 1,
      issueCount: 1,
      totalTransferAmount: 250000,
      totalOrderAmount: 190000,
      totalShippingFee: 45000,
      totalActualShippingFee: 31000,
      actualShippingCount: 2,
      shippingDifferenceTotal: -1000,
      mismatchCount: 1,
    });

    const daily = buildDailyRecap(rows);
    expect(daily).toHaveLength(2);
    expect(daily[0]).toMatchObject({
      date: "2026-12-30",
      outletName: "Jombang",
      totalTransferAmount: 50000,
      totalShippingFee: 10000,
      totalActualShippingFee: 14000,
      actualShippingCount: 1,
      shippingDifferenceTotal: -4000,
      count: 1,
    });
    expect(daily[1]).toMatchObject({
      date: "2026-12-30",
      outletName: "Sawangan",
      totalTransferAmount: 200000,
      totalOrderAmount: 190000,
      totalShippingFee: 35000,
      totalActualShippingFee: 17000,
      actualShippingCount: 1,
      shippingDifferenceTotal: 3000,
      verifiedCount: 1,
      pendingCount: 1,
    });

    const bankRecap = buildBankRecap(rows);
    expect(bankRecap).toHaveLength(2);
    expect(bankRecap[0].label).toBe("BCA Tangsel");
    expect(bankRecap[0].totalTransferAmount).toBe(200000);
  });

  it("filters by status, source, bankAccountId, and search query including receipt item names", () => {
    const rows = [
      makeRow({ id: "1", order_source: "pos", status: "verified" }),
      makeRow({
        id: "2",
        order_source: "whatsapp",
        status: "pending",
        bank_account_id: "ba-2",
        sender_name: "Siti",
        courier_name: "Paxel",
        tracking_number: "AWB-991",
        receipt_items: [{ name: "Keripik Pedas", qty: 1, unit_price: 25000, subtotal: 25000 }],
      }),
    ];

    expect(
      filterTransferProofs(rows, {
        status: "pending",
        source: "whatsapp",
        bankAccountId: "ba-2",
        query: "keripik",
      }),
    ).toHaveLength(1);
    expect(
      filterTransferProofs(rows, {
        status: "all",
        source: "all",
        bankAccountId: "",
        query: "paxel",
      }),
    ).toHaveLength(1);
    expect(
      filterTransferProofs(rows, {
        status: "all",
        source: "all",
        bankAccountId: "",
        query: "AWB-991",
      }),
    ).toHaveLength(1);
    expect(
      filterTransferProofs(rows, {
        status: "verified",
        source: "all",
        bankAccountId: "",
        query: "STR-001",
      }),
    ).toHaveLength(1);
    expect(
      filterTransferProofs(rows, {
        status: "all",
        source: "all",
        bankAccountId: "",
        query: "tidak-ada",
      }),
    ).toHaveLength(0);
  });

  it("computes receipt item discount accurately", () => {
    expect(getReceiptItemDiscount({ qty: 1, unit_price: 94000, subtotal: 47000 })).toBe(47000);
    expect(getReceiptItemDiscount({ qty: 2, unit_price: 50000, subtotal: 85000 })).toBe(15000);
    expect(getReceiptItemDiscount({ qty: 1, unit_price: 65000, subtotal: 65000 })).toBe(0);
    expect(getReceiptItemDiscount({ qty: 1, unit_price: 0, subtotal: 30000 })).toBe(0);
    expect(getReceiptItemDiscount({ qty: 1, unit_price: 50000, subtotal: 60000 })).toBe(0);
  });

  it("updates receipt item rows while preserving discount subtotals when appropriate", () => {
    const base = { key: "k1", name: "Abon Ori", qty: 1, unit_price: 94000, subtotal: 47000 };

    expect(updateReceiptItemRow(base, { name: "Abon Ayam Ori" })).toEqual({
      key: "k1",
      name: "Abon Ayam Ori",
      qty: 1,
      unit_price: 94000,
      subtotal: 47000,
    });

    expect(updateReceiptItemRow(base, { subtotal: 40000 })).toEqual({
      key: "k1",
      name: "Abon Ori",
      qty: 1,
      unit_price: 94000,
      subtotal: 40000,
    });

    expect(updateReceiptItemRow(base, { qty: 2 })).toEqual({
      key: "k1",
      name: "Abon Ori",
      qty: 2,
      unit_price: 94000,
      subtotal: 188000,
    });

    expect(updateReceiptItemRow(base, { unit_price: 50000 })).toEqual({
      key: "k1",
      name: "Abon Ori",
      qty: 1,
      unit_price: 50000,
      subtotal: 50000,
    });

    expect(updateReceiptItemRow(base, { qty: 0, unit_price: -100, subtotal: -500 })).toEqual({
      key: "k1",
      name: "Abon Ori",
      qty: 1,
      unit_price: 0,
      subtotal: 0,
    });
  });

  it("exposes shipping_receipt file kind label", () => {
    expect(TRANSFER_FILE_KIND_LABELS.shipping_receipt).toBe("Struk Ekspedisi");
  });

  it("computes shipping difference accurately including zero actual shipping", () => {
    expect(
      getShippingDifference({ shipping_fee: 20000, actual_shipping_fee: null }),
    ).toEqual({
      state: "no_actual_shipping",
      customerShipping: 20000,
      actualShipping: null,
      difference: 0,
    });
    expect(
      getShippingDifference({ shipping_fee: 20000, actual_shipping_fee: 20000 }),
    ).toEqual({
      state: "matched",
      customerShipping: 20000,
      actualShipping: 20000,
      difference: 0,
    });
    expect(
      getShippingDifference({ shipping_fee: 20000, actual_shipping_fee: 17000 }),
    ).toEqual({
      state: "surplus",
      customerShipping: 20000,
      actualShipping: 17000,
      difference: 3000,
    });
    expect(
      getShippingDifference({ shipping_fee: 20000, actual_shipping_fee: 24000 }),
    ).toEqual({
      state: "shortfall",
      customerShipping: 20000,
      actualShipping: 24000,
      difference: -4000,
    });
    expect(
      getShippingDifference({ shipping_fee: 15000, actual_shipping_fee: 0 }),
    ).toEqual({
      state: "surplus",
      customerShipping: 15000,
      actualShipping: 0,
      difference: 15000,
    });
  });
});
