import { describe, expect, it } from "vitest";
import { isoToWIBLocalInput } from "@/lib/date";
import type { TransactionGroup, TransactionVariant } from "./transactionData";
import {
  buildDuplicateOrderSeed,
  buildSaveAndNewResetState,
  formatNumberInput,
  getMerchantVariantPrice,
  isCreateOrderDirty,
  isEditOrderDirty,
  onlyDigits,
  parseNumberInput,
  type EditOrderSnapshot,
} from "./transactionFormUtils";

const VARIANTS: TransactionVariant[] = [
  {
    id: "v-1",
    name: "Abon Original",
    base_price: 25000,
    product_variant_prices: [
      { food_merchant_id: "m-go", price: 32000 },
      { food_merchant_id: "m-sp", price: 30000 },
    ],
  },
  {
    id: "v-2",
    name: "Abon Pedas",
    base_price: 27000,
    product_variant_prices: [],
  },
];

const SAMPLE_GROUP: TransactionGroup = {
  order_id: "order-1",
  orderNumber: "GF-12345",
  date: "2026-12-20T05:30:00.000Z",
  outlet: "Sawangan",
  merchant: "GoFood",
  merchantColor: "#00aa13",
  qty: 3,
  gross: 91000,
  fee: 18000,
  net: 73000,
  company_expense: 0,
  total_hpp: 45000,
  is_fake: false,
  rows: [
    {
      id: "row-1",
      order_id: "order-1",
      order_number: "GF-12345",
      transaction_date: "2026-12-20T05:30:00.000Z",
      qty: 2,
      initial_price: 28000,
      deduction_fee: 12000,
      net_profit: 44000,
      company_expense: 0,
      is_fake: false,
      outlet_id: "out-1",
      food_merchant_id: "m-go",
      product_variant_id: "v-1",
      outlets: { name: "Sawangan" },
      food_merchants: { name: "GoFood", color: "#00aa13" },
      product_variants: { name: "Abon Original" },
    },
    {
      id: "row-2",
      order_id: "order-1",
      order_number: "GF-12345",
      transaction_date: "2026-12-20T05:30:00.000Z",
      qty: 1,
      initial_price: 27000,
      deduction_fee: 6000,
      net_profit: 29000,
      company_expense: 0,
      is_fake: false,
      outlet_id: "out-1",
      food_merchant_id: "m-go",
      product_variant_id: "v-unknown",
      outlets: { name: "Sawangan" },
      food_merchants: { name: "GoFood", color: "#00aa13" },
      product_variants: { name: "Varian Lama" },
    },
  ],
};

describe("transactionFormUtils", () => {
  describe("number and price helpers", () => {
    it("strips non-digits and formats/parses id-ID currency strings", () => {
      expect(onlyDigits("Rp 12.500,-")).toBe("12500");
      expect(formatNumberInput("25000")).toBe("25.000");
      expect(formatNumberInput(0)).toBe("0");
      expect(formatNumberInput("")).toBe("");
      expect(parseNumberInput("1.234.567")).toBe(1234567);
      expect(parseNumberInput("")).toBe(0);
    });

    it("resolves merchant-specific variant price with fallback to base_price", () => {
      expect(getMerchantVariantPrice(VARIANTS, "v-1", "m-go")).toBe(32000);
      expect(getMerchantVariantPrice(VARIANTS, "v-1", "m-other")).toBe(25000);
      expect(getMerchantVariantPrice(VARIANTS, "v-2", "m-go")).toBe(27000);
      expect(getMerchantVariantPrice(VARIANTS, "missing", "m-go")).toBe(0);
    });
  });

  describe("buildDuplicateOrderSeed", () => {
    const nowIso = "2026-12-29T00:00:00.000Z";

    it("clears orderNumber, refreshes date to now WIB, strips row ids, and uses latest merchant price", () => {
      const seed = buildDuplicateOrderSeed(
        SAMPLE_GROUP,
        "super_admin",
        null,
        VARIANTS,
        nowIso,
      );

      expect(seed.outletId).toBe("out-1");
      expect(seed.orderNumber).toBe("");
      expect(seed.merchantId).toBe("m-go");
      expect(seed.date).toBe(isoToWIBLocalInput(nowIso));
      expect(seed.netIncome).toBe("73.000");
      expect(seed.isFake).toBe(false);
      expect(seed.companyExpense).toBe("");
      expect(seed.items).toEqual([
        {
          key: 1,
          product_variant_id: "v-1",
          qty: 2,
          initial_price: "32.000",
        },
        {
          key: 2,
          product_variant_id: "v-unknown",
          qty: 1,
          initial_price: "27.000",
        },
      ]);
      expect(seed.items[0].id).toBeUndefined();
    });

    it("forces kasir outletId to myOutletId and preserves fake order companyExpense", () => {
      const fakeGroup: TransactionGroup = {
        ...SAMPLE_GROUP,
        is_fake: true,
        company_expense: 100000,
        net: 0,
        rows: [],
      };
      const seed = buildDuplicateOrderSeed(
        fakeGroup,
        "kasir",
        "my-outlet",
        VARIANTS,
        nowIso,
      );

      expect(seed.outletId).toBe("my-outlet");
      expect(seed.merchantId).toBe("");
      expect(seed.netIncome).toBe("");
      expect(seed.isFake).toBe(true);
      expect(seed.companyExpense).toBe("100.000");
      expect(seed.items).toEqual([
        { key: 1, product_variant_id: "", qty: 1, initial_price: "" },
      ]);
    });
  });

  describe("buildSaveAndNewResetState", () => {
    it("retains outletId, merchantId, and date while resetting order fields and items", () => {
      const next = buildSaveAndNewResetState(
        {
          outletId: "out-1",
          merchantId: "m-go",
          date: "2026-12-29T07:00",
        },
        999,
      );

      expect(next).toEqual({
        outletId: "out-1",
        merchantId: "m-go",
        date: "2026-12-29T07:00",
        orderNumber: "",
        netIncome: "",
        isFake: false,
        companyExpense: "",
        items: [{ key: 999, product_variant_id: "", qty: 1, initial_price: "" }],
      });
    });
  });

  describe("isCreateOrderDirty", () => {
    const emptyItems = [{ product_variant_id: "", qty: 1, initial_price: "" }];

    it("treats retained merchantId after save-and-new as clean", () => {
      expect(
        isCreateOrderDirty(
          {
            orderNumber: "",
            merchantId: "m-go",
            netIncome: "",
            companyExpense: "",
            items: emptyItems,
          },
          "m-go",
        ),
      ).toBe(false);
    });

    it("returns true when merchant differs from retained or any field/item is filled", () => {
      expect(
        isCreateOrderDirty(
          {
            orderNumber: "",
            merchantId: "m-sp",
            netIncome: "",
            companyExpense: "",
            items: emptyItems,
          },
          "m-go",
        ),
      ).toBe(true);

      expect(
        isCreateOrderDirty(
          {
            orderNumber: "  GF-1 ",
            merchantId: "m-go",
            netIncome: "",
            companyExpense: "",
            items: emptyItems,
          },
          "m-go",
        ),
      ).toBe(true);

      expect(
        isCreateOrderDirty(
          {
            orderNumber: "",
            merchantId: "m-go",
            netIncome: "50.000",
            companyExpense: "",
            items: emptyItems,
          },
          "m-go",
        ),
      ).toBe(true);

      expect(
        isCreateOrderDirty(
          {
            orderNumber: "",
            merchantId: "m-go",
            netIncome: "",
            companyExpense: "",
            items: [{ product_variant_id: "v-1", qty: 1, initial_price: "" }],
          },
          "m-go",
        ),
      ).toBe(true);

      expect(
        isCreateOrderDirty(
          {
            orderNumber: "",
            merchantId: "m-go",
            netIncome: "",
            companyExpense: "",
            items: [{ product_variant_id: "", qty: 2, initial_price: "" }],
          },
          "m-go",
        ),
      ).toBe(true);
    });
  });

  describe("isEditOrderDirty", () => {
    const base: EditOrderSnapshot = {
      outletId: "out-1",
      orderNumber: "GF-123",
      merchantId: "m-go",
      date: "2026-12-20T12:30",
      netIncome: "73.000",
      isFake: false,
      companyExpense: "0",
      items: [
        { product_variant_id: "v-1", qty: 2, initial_price: "32.000" },
      ],
    };

    it("returns false when snapshot matches (ignoring outer whitespace on orderNumber)", () => {
      expect(
        isEditOrderDirty(base, {
          ...base,
          orderNumber: "  GF-123  ",
          items: [{ ...base.items[0] }],
        }),
      ).toBe(false);
    });

    it("detects changes to header fields or items", () => {
      expect(isEditOrderDirty(base, { ...base, outletId: "out-2" })).toBe(true);
      expect(isEditOrderDirty(base, { ...base, orderNumber: "GF-124" })).toBe(true);
      expect(isEditOrderDirty(base, { ...base, merchantId: "m-sp" })).toBe(true);
      expect(isEditOrderDirty(base, { ...base, date: "2026-12-20T13:00" })).toBe(true);
      expect(isEditOrderDirty(base, { ...base, netIncome: "70.000" })).toBe(true);
      expect(isEditOrderDirty(base, { ...base, isFake: true })).toBe(true);
      expect(isEditOrderDirty(base, { ...base, companyExpense: "100.000" })).toBe(true);
      expect(
        isEditOrderDirty(base, {
          ...base,
          items: [
            ...base.items,
            { product_variant_id: "v-2", qty: 1, initial_price: "27.000" },
          ],
        }),
      ).toBe(true);
      expect(
        isEditOrderDirty(base, {
          ...base,
          items: [{ product_variant_id: "v-1", qty: 3, initial_price: "32.000" }],
        }),
      ).toBe(true);
      expect(
        isEditOrderDirty(base, {
          ...base,
          items: [{ product_variant_id: "v-1", qty: 2, initial_price: "30.000" }],
        }),
      ).toBe(true);
    });
  });
});
