import { describe, expect, it } from "vitest";
import type { TransactionVariant } from "./transactionData";
import {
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
