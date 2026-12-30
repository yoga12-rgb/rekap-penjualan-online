import { describe, expect, it } from "vitest";
import {
  buildTransferExtractionMessages,
  matchBankAccountId,
  mergeExtractedTransferIntoForm,
  parseTransferExtractionResponse,
  type TransferBankOption,
} from "./transferExtract";

const BANK_ACCOUNTS: TransferBankOption[] = [
  {
    id: "ba-bca",
    label: "BCA Tangsel",
    bank_name: "BCA",
    account_number: "1234-567-890",
    account_holder: "PT Rajaklana Kuliner",
  },
  {
    id: "ba-mandiri",
    label: "Mandiri Pusat",
    bank_name: "Mandiri",
    account_number: "155000998877",
    account_holder: "Yoga Septriana",
  },
];

describe("matchBankAccountId", () => {
  it("matches exact digits, masked trailing digits, and bank/holder label", () => {
    expect(matchBankAccountId("BCA", "1234567890", BANK_ACCOUNTS)).toBe("ba-bca");
    expect(matchBankAccountId("BCA", "****7890", BANK_ACCOUNTS)).toBe("ba-bca");
    expect(matchBankAccountId("Mandiri Yoga Septriana", null, BANK_ACCOUNTS)).toBe("ba-mandiri");
    expect(matchBankAccountId("BRI Lainnya", "99991111", BANK_ACCOUNTS)).toBeNull();
    expect(matchBankAccountId(null, null, BANK_ACCOUNTS)).toBeNull();
  });
});

describe("buildTransferExtractionMessages", () => {
  it("labels transfer proof, POS receipt, and shipping receipt images distinctly with prompt-injection guard", () => {
    const messages = buildTransferExtractionMessages({
      todayWib: "2026-12-30",
      bankAccounts: BANK_ACCOUNTS,
      transferImage: { mime: "image/jpeg", base64: "aaa" },
      receiptImage: { mime: "image/png", base64: "bbb" },
      shippingImage: { mime: "image/webp", base64: "ccc" },
    });

    expect(messages).toHaveLength(2);
    const [systemMsg, userMsg] = messages;
    expect(systemMsg.role).toBe("system");
    if (systemMsg.role === "system") {
      expect(systemMsg.content).toContain("ba-bca");
      expect(systemMsg.content).toContain("BCA Tangsel");
      expect(systemMsg.content.toLowerCase()).toContain("tidak tepercaya");
      expect(systemMsg.content).toContain("reference_number");
      expect(systemMsg.content).toContain("receipt_number");
      expect(systemMsg.content).toContain("actual_shipping_fee");
      expect(systemMsg.content).toContain("courier_name");
      expect(systemMsg.content).toContain("tracking_number");
      expect(systemMsg.content.toLowerCase()).toContain("jangan pernah menyalin");
      expect(systemMsg.content.toLowerCase()).toContain("setelah diskon");
    }

    expect(userMsg.role).toBe("user");
    if (userMsg.role === "user") {
      const joinedText = userMsg.content
        .filter((p) => p.type === "text")
        .map((p) => p.text)
        .join("\n");
      expect(joinedText).toContain("BUKTI TRANSFER");
      expect(joinedText).toContain("STRUK POS");
      expect(joinedText).toContain("STRUK / RESI EKSPEDISI");
      expect(
        userMsg.content.filter((p) => p.type === "image_url"),
      ).toHaveLength(3);
    }
  });
});

describe("parseTransferExtractionResponse", () => {
  it("parses fenced JSON, string rupiah amounts, numeric confidence, and derives item totals", () => {
    const raw = [
      "```json",
      JSON.stringify({
        transfer_amount: "Rp 120.000",
        transfer_date: "2026-12-30T14:22:00Z",
        transfer_time: "14.22",
        sender_name: "Budi Santoso",
        sender_bank: "m-BCA",
        reference_number: "REF123456",
        bank_account_id: "unknown",
        destination_account_detected: "BCA ****7890",
        receipt_number: "POS-9988",
        order_amount: "100.000",
        shipping_fee: "20000",
        actual_shipping_fee: "Rp 17.500",
        courier_name: "Paxel",
        tracking_number: "EM.PAXEL-12345",
        order_source_hint: "whatsapp",
        receipt_items: [
          { name: "Abon Sapi", qty: 2, unit_price: 35000, subtotal: null },
          { name: "Keripik", qty: 1, unit_price: null, subtotal: 30000 },
          { name: "   ", qty: 1, unit_price: 5000, subtotal: 5000 },
        ],
        notes: "Kirim via GoSend",
        confidence: 0.92,
        warning: null,
      }),
      "```",
    ].join("\n");

    const parsed = parseTransferExtractionResponse(raw, BANK_ACCOUNTS);
    expect("data" in parsed).toBe(true);
    if ("data" in parsed) {
      expect(parsed.data.transfer_amount).toBe(120000);
      expect(parsed.data.transfer_date).toBe("2026-12-30");
      expect(parsed.data.transfer_time).toBe("14:22");
      expect(parsed.data.bank_account_id).toBe("ba-bca");
      expect(parsed.data.order_amount).toBe(100000);
      expect(parsed.data.shipping_fee).toBe(20000);
      expect(parsed.data.actual_shipping_fee).toBe(17500);
      expect(parsed.data.courier_name).toBe("Paxel");
      expect(parsed.data.tracking_number).toBe("EM.PAXEL-12345");
      expect(parsed.data.order_source_hint).toBe("whatsapp");
      expect(parsed.data.confidence).toBe("high");
      expect(parsed.data.receipt_items).toEqual([
        { name: "Abon Sapi", qty: 2, unit_price: 35000, subtotal: 70000 },
        { name: "Keripik", qty: 1, unit_price: 30000, subtotal: 30000 },
      ]);
    }
  });

  it("returns error for malformed JSON", () => {
    expect(parseTransferExtractionResponse("{bad", BANK_ACCOUNTS)).toHaveProperty("error");
    expect(parseTransferExtractionResponse(null, BANK_ACCOUNTS)).toHaveProperty("error");
  });

  it("clears reference_number when it copies receipt_number (exact or normalized)", () => {
    const exactCopy = parseTransferExtractionResponse(
      JSON.stringify({
        reference_number: "00008/Pamulang/301226",
        receipt_number: "00008/Pamulang/301226",
      }),
      BANK_ACCOUNTS,
    );
    expect("data" in exactCopy).toBe(true);
    if ("data" in exactCopy) {
      expect(exactCopy.data.reference_number).toBeNull();
      expect(exactCopy.data.receipt_number).toBe("00008/Pamulang/301226");
    }

    const normalizedCopy = parseTransferExtractionResponse(
      JSON.stringify({
        reference_number: "00008-PAMULANG-301226",
        receipt_number: "00008/Pamulang/301226",
      }),
      BANK_ACCOUNTS,
    );
    expect("data" in normalizedCopy).toBe(true);
    if ("data" in normalizedCopy) {
      expect(normalizedCopy.data.reference_number).toBeNull();
      expect(normalizedCopy.data.receipt_number).toBe("00008/Pamulang/301226");
    }
  });

  it("preserves distinct reference_number, transfer-only reference_number, and explicit discounted item subtotals", () => {
    const distinct = parseTransferExtractionResponse(
      JSON.stringify({
        reference_number: "REF-SEABANK-881",
        receipt_number: "00008/Pamulang/301226",
        receipt_items: [
          { name: "Abon", qty: 1, unit_price: 94000, subtotal: 47000 },
        ],
      }),
      BANK_ACCOUNTS,
    );
    expect("data" in distinct).toBe(true);
    if ("data" in distinct) {
      expect(distinct.data.reference_number).toBe("REF-SEABANK-881");
      expect(distinct.data.receipt_number).toBe("00008/Pamulang/301226");
      expect(distinct.data.receipt_items).toEqual([
        { name: "Abon", qty: 1, unit_price: 94000, subtotal: 47000 },
      ]);
    }

    const transferOnly = parseTransferExtractionResponse(
      JSON.stringify({
        reference_number: "REF-SEABANK-999",
        receipt_number: null,
      }),
      BANK_ACCOUNTS,
    );
    expect("data" in transferOnly).toBe(true);
    if ("data" in transferOnly) {
      expect(transferOnly.data.reference_number).toBe("REF-SEABANK-999");
      expect(transferOnly.data.receipt_number).toBeNull();
    }

    const trackingCopy = parseTransferExtractionResponse(
      JSON.stringify({
        reference_number: "EM.PAXEL-12345",
        tracking_number: "em paxel 12345",
      }),
      BANK_ACCOUNTS,
    );
    expect("data" in trackingCopy).toBe(true);
    if ("data" in trackingCopy) {
      expect(trackingCopy.data.reference_number).toBeNull();
      expect(trackingCopy.data.tracking_number).toBe("em paxel 12345");
    }
  });
});

describe("mergeExtractedTransferIntoForm", () => {
  const extracted = {
    transfer_amount: 120000,
    transfer_date: "2026-12-29",
    transfer_time: "15:30",
    sender_name: "Siti",
    sender_bank: "Livin Mandiri",
    reference_number: "REF-99",
    bank_account_id: "ba-bca",
    destination_account_detected: "BCA 7890",
    receipt_number: "POS-77",
    order_amount: 100000,
    shipping_fee: 20000,
    actual_shipping_fee: 17500,
    courier_name: "Paxel",
    tracking_number: "EM.PAXEL-12345",
    order_source_hint: "whatsapp" as const,
    receipt_items: [{ name: "Abon Original", qty: 2, unit_price: 50000, subtotal: 100000 }],
    notes: "GoSend",
    confidence: "high" as const,
    warning: null,
  };

  it("preserves user-entered fields when overwriteExisting is false", () => {
    const res = mergeExtractedTransferIntoForm({
      current: {
        bankAccountId: "",
        orderSource: "pos",
        transferDate: "2026-12-30",
        transferTime: "",
        transferAmount: "125.000",
        orderAmount: "",
        shippingFee: "",
        actualShippingFee: "",
        courierName: "",
        trackingNumber: "",
        senderName: "",
        senderBank: "",
        referenceNumber: "",
        receiptNumber: "",
        receiptItems: [],
        notes: "",
      },
      touched: { transferDate: false, orderSource: false },
      extracted,
      overwriteExisting: false,
    });

    expect(res.next.transferAmount).toBe("125.000");
    expect(res.skippedLabels).toContain("Nominal Transfer");
    expect(res.next.bankAccountId).toBe("ba-bca");
    expect(res.next.orderSource).toBe("whatsapp");
    expect(res.next.receiptNumber).toBe("POS-77");
    expect(res.next.actualShippingFee).toBe("17.500");
    expect(res.next.courierName).toBe("Paxel");
    expect(res.next.trackingNumber).toBe("EM.PAXEL-12345");
    expect(res.next.receiptItems).toHaveLength(1);
  });

  it("overwrites all extracted fields when overwriteExisting is true", () => {
    const res = mergeExtractedTransferIntoForm({
      current: {
        bankAccountId: "ba-mandiri",
        orderSource: "pos",
        transferDate: "2026-12-30",
        transferTime: "08:00",
        transferAmount: "50.000",
        orderAmount: "50.000",
        shippingFee: "0",
        actualShippingFee: "10.000",
        courierName: "JNE",
        trackingNumber: "OLD-AWB",
        senderName: "Lama",
        senderBank: "BRI",
        referenceNumber: "OLD",
        receiptNumber: "OLD-POS",
        receiptItems: [],
        notes: "Lama",
      },
      touched: { transferDate: true, orderSource: true },
      extracted,
      overwriteExisting: true,
    });

    expect(res.skippedLabels).toEqual([]);
    expect(res.next.transferAmount).toBe("120.000");
    expect(res.next.bankAccountId).toBe("ba-bca");
    expect(res.next.receiptNumber).toBe("POS-77");
    expect(res.next.actualShippingFee).toBe("17.500");
    expect(res.next.courierName).toBe("Paxel");
    expect(res.next.trackingNumber).toBe("EM.PAXEL-12345");
  });
});
