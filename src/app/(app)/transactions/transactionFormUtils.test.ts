import { describe, expect, it } from "vitest";
import type { TransactionVariant } from "./transactionData";
import {
  buildSaveAndNewResetState,
  calculateOrderTotals,
  formatNumberInput,
  getMerchantVariantPrice,
  isCreateOrderDirty,
  isEditOrderDirty,
  onlyDigits,
  parseNumberInput,
  parseQtyDigits,
  validateOrderFormInput,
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
        isPreorder: false,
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
            isPreorder: true,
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
      expect(isEditOrderDirty(base, { ...base, isPreorder: true })).toBe(true);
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

  describe("parseQtyDigits", () => {
    it("cleans non-digits and returns positive integers or null", () => {
      expect(parseQtyDigits("3")).toBe(3);
      expect(parseQtyDigits(" 12 pcs ")).toBe(12);
      expect(parseQtyDigits("0")).toBeNull();
      expect(parseQtyDigits("00")).toBeNull();
      expect(parseQtyDigits("")).toBeNull();
      expect(parseQtyDigits("abc")).toBeNull();
    });
  });

  describe("calculateOrderTotals", () => {
    it("computes gross, net, fee, feePercent, totalQty, and fake order burn cost", () => {
      const normal = calculateOrderTotals(
        [
          { qty: 2, initial_price: "30.000" },
          { qty: 1, initial_price: "40.000" },
        ],
        "70.000",
        "",
      );
      expect(normal.gross).toBe(100000);
      expect(normal.net).toBe(70000);
      expect(normal.fee).toBe(30000);
      expect(normal.feePercent).toBeCloseTo(30, 5);
      expect(normal.totalQty).toBe(3);
      expect(normal.isNetTooHigh).toBe(false);
      expect(normal.burnCost).toBe(0);

      const tooHigh = calculateOrderTotals(
        [{ qty: 1, initial_price: "50.000" }],
        "60.000",
        "",
      );
      expect(tooHigh.fee).toBe(0);
      expect(tooHigh.isNetTooHigh).toBe(true);

      const fake = calculateOrderTotals(
        [{ qty: 2, initial_price: "50.000" }],
        "70.000",
        "120.000",
      );
      expect(fake.companyExpenseValue).toBe(120000);
      expect(fake.burnCost).toBe(50000);
      expect(fake.isCompanyExpenseTooLow).toBe(false);

      const fakeTooLow = calculateOrderTotals(
        [{ qty: 2, initial_price: "50.000" }],
        "70.000",
        "60.000",
      );
      expect(fakeTooLow.burnCost).toBe(0);
      expect(fakeTooLow.isCompanyExpenseTooLow).toBe(true);
    });
  });

  describe("validateOrderFormInput", () => {
    const validBase = {
      outletId: "out-1",
      merchantId: "m-go",
      date: "2026-12-30T10:00",
      netIncome: "70.000",
      isFake: false,
      companyExpense: "",
      items: [{ product_variant_id: "v-1", qty: 2, initial_price: "50.000" }],
    };

    it("accepts valid normal and fake orders", () => {
      expect(validateOrderFormInput(validBase)).toEqual({
        valid: true,
        gross: 100000,
        net: 70000,
        fee: 30000,
        companyExpense: 0,
      });

      expect(
        validateOrderFormInput({
          ...validBase,
          isFake: true,
          companyExpense: "100.000",
        }),
      ).toEqual({
        valid: true,
        gross: 100000,
        net: 70000,
        fee: 30000,
        companyExpense: 100000,
      });
    });

    it("rejects missing required fields, invalid items, net > gross, and invalid fake order expense", () => {
      expect(validateOrderFormInput({ ...validBase, outletId: "" }).valid).toBe(
        false,
      );
      expect(validateOrderFormInput({ ...validBase, merchantId: "" }).valid).toBe(
        false,
      );
      expect(validateOrderFormInput({ ...validBase, date: "" }).valid).toBe(
        false,
      );
      expect(
        validateOrderFormInput({
          ...validBase,
          items: [{ product_variant_id: "", qty: 1, initial_price: "25.000" }],
        }).valid,
      ).toBe(false);
      expect(
        validateOrderFormInput({
          ...validBase,
          items: [{ product_variant_id: "v-1", qty: 0, initial_price: "25.000" }],
        }).valid,
      ).toBe(false);
      expect(
        validateOrderFormInput({
          ...validBase,
          items: [{ product_variant_id: "v-1", qty: 1.5, initial_price: "25.000" }],
        }).valid,
      ).toBe(false);
      expect(
        validateOrderFormInput({ ...validBase, netIncome: "" }).valid,
      ).toBe(false);
      expect(
        validateOrderFormInput({ ...validBase, netIncome: "120.000" }).valid,
      ).toBe(false);
      expect(
        validateOrderFormInput({
          ...validBase,
          isFake: true,
          companyExpense: "",
        }).valid,
      ).toBe(false);
      expect(
        validateOrderFormInput({
          ...validBase,
          isFake: true,
          companyExpense: "60.000",
        }).valid,
      ).toBe(false);
    });
  });
});
