import { describe, expect, it } from "vitest";
import {
  applyBulkAdjustmentToPriceEdits,
  buildBulkAdjustmentPreview,
  buildBulkSavePayload,
  buildSavedPriceMap,
  calculateAdjustedPrice,
  clearProductEditsForIds,
  computeDirtyProductIds,
  countDirtyCells,
  formatNumberInput,
  getEffectiveMerchantPriceNumber,
  getEffectiveMerchantPriceRaw,
  getEffectiveProductFieldNumber,
  getEffectiveProductFieldRaw,
  isMerchantPriceDirty,
  isProductFieldDirty,
  normalizeDigits,
  onlyDigits,
  parseNumberInput,
  priceKey,
  pruneMatchingProductFieldEdit,
  roundPrice,
  setMerchantPriceEdit,
  setProductFieldEdit,
  type PriceEditsMap,
  type ProductCatalogMerchant,
  type ProductCatalogPriceRow,
  type ProductCatalogRow,
  type ProductEditsMap,
} from "./productCatalogUtils";

const MERCHANTS: ProductCatalogMerchant[] = [
  { id: "m-gofood", name: "GoFood" },
  { id: "m-grabfood", name: "GrabFood" },
];

const ROWS: ProductCatalogRow[] = [
  {
    id: "p-1",
    name: "Ayam Geprek",
    hpp: 12000,
    base_price: 23000,
    created_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "p-2",
    name: "Es Teh Manis",
    hpp: 0,
    base_price: 5000,
    created_at: "2026-01-02T00:00:00.000Z",
  },
  {
    id: "p-3",
    name: "Nasi Uduk",
    hpp: 8000,
    base_price: 15000,
    created_at: "2026-01-03T00:00:00.000Z",
  },
];

const PRICES: ProductCatalogPriceRow[] = [
  { product_variant_id: "p-1", food_merchant_id: "m-gofood", price: 30000 },
  { product_variant_id: "p-3", food_merchant_id: "m-gofood", price: 18000 },
  { product_variant_id: "p-3", food_merchant_id: "m-grabfood", price: 19000 },
];

describe("number formatting & parsing helpers", () => {
  it("strips non-digits and formats Indonesian thousands separators", () => {
    expect(onlyDigits("Rp 25.000")).toBe("25000");
    expect(formatNumberInput("25000")).toBe("25.000");
    expect(formatNumberInput(0)).toBe("0");
    expect(formatNumberInput("")).toBe("");
    expect(formatNumberInput("Rp 12.500")).toBe("12.500");
  });

  it("normalizes leading zeros and parses numbers", () => {
    expect(normalizeDigits("025000")).toBe("25000");
    expect(normalizeDigits("000")).toBe("0");
    expect(normalizeDigits("")).toBe("");
    expect(parseNumberInput("25.000")).toBe(25000);
    expect(parseNumberInput("")).toBe(0);
    expect(priceKey("p-1", "m-gofood")).toBe("p-1:m-gofood");
  });
});

describe("roundPrice", () => {
  it("clamps negatives to zero and rounds per mode", () => {
    expect(roundPrice(-1500, "none")).toBe(0);
    expect(roundPrice(-1500, "500")).toBe(0);
    expect(roundPrice(12345.6, "none")).toBe(12346);
    expect(roundPrice(25249, "500")).toBe(25000);
    expect(roundPrice(25250, "500")).toBe(25500);
    expect(roundPrice(25750, "500")).toBe(26000);
    expect(roundPrice(25499, "1000")).toBe(25000);
    expect(roundPrice(25500, "1000")).toBe(26000);
  });
});

describe("calculateAdjustedPrice", () => {
  it("calculates percentage markup from base_price with rounding", () => {
    expect(
      calculateAdjustedPrice({
        basePrice: 23000,
        currentMerchantPrice: 30000,
        source: "base_price",
        mode: "percent_add",
        amount: 20,
        rounding: "500",
      }),
    ).toBe(27500);
  });

  it("calculates fixed add from base_price with no rounding", () => {
    expect(
      calculateAdjustedPrice({
        basePrice: 23000,
        currentMerchantPrice: null,
        source: "base_price",
        mode: "fixed_add",
        amount: 5000,
        rounding: "none",
      }),
    ).toBe(28000);
  });

  it("uses currentMerchantPrice when present and falls back to basePrice when null", () => {
    expect(
      calculateAdjustedPrice({
        basePrice: 23000,
        currentMerchantPrice: 30000,
        source: "current_merchant",
        mode: "fixed_add",
        amount: -2000,
        rounding: "none",
      }),
    ).toBe(28000);

    expect(
      calculateAdjustedPrice({
        basePrice: 23000,
        currentMerchantPrice: null,
        source: "current_merchant",
        mode: "fixed_add",
        amount: -2000,
        rounding: "none",
      }),
    ).toBe(21000);

    expect(
      calculateAdjustedPrice({
        basePrice: 1000,
        currentMerchantPrice: 1500,
        source: "current_merchant",
        mode: "fixed_add",
        amount: -5000,
        rounding: "none",
      }),
    ).toBe(0);
  });

  it("returns null for reset_fallback", () => {
    expect(
      calculateAdjustedPrice({
        basePrice: 23000,
        currentMerchantPrice: 30000,
        source: "reset_fallback",
        mode: "percent_add",
        amount: 20,
        rounding: "500",
      }),
    ).toBeNull();
  });
});

describe("delta state helpers", () => {
  const savedMap = buildSavedPriceMap(PRICES);

  it("tracks product field edits and clears dirty status when reverted", () => {
    let edits: ProductEditsMap = {};
    expect(isProductFieldDirty(ROWS[0], "hpp", edits)).toBe(false);
    expect(getEffectiveProductFieldRaw(ROWS[0], "hpp", edits)).toBe("12000");

    edits = setProductFieldEdit(edits, ROWS[0], "hpp", "15.000");
    expect(isProductFieldDirty(ROWS[0], "hpp", edits)).toBe(true);
    expect(getEffectiveProductFieldNumber(ROWS[0], "hpp", edits)).toBe(15000);

    edits = setProductFieldEdit(edits, ROWS[0], "hpp", "12.000");
    expect(isProductFieldDirty(ROWS[0], "hpp", edits)).toBe(false);
    expect(edits["p-1"]).toBeUndefined();
  });

  it("does not falsely mark saved 0 hpp as dirty when cleared to empty string", () => {
    let edits: ProductEditsMap = {};
    edits = setProductFieldEdit(edits, ROWS[1], "hpp", "");
    expect(getEffectiveProductFieldRaw(ROWS[1], "hpp", edits)).toBe("");
    expect(isProductFieldDirty(ROWS[1], "hpp", edits)).toBe(false);

    edits = pruneMatchingProductFieldEdit(edits, ROWS[1], "hpp");
    expect(edits["p-2"]).toBeUndefined();
    expect(getEffectiveProductFieldRaw(ROWS[1], "hpp", edits)).toBe("0");
  });

  it("tracks merchant price edits including null -> value -> null and saved -> empty (delete)", () => {
    let priceEdits: PriceEditsMap = {};
    expect(getEffectiveMerchantPriceRaw("p-1", "m-grabfood", savedMap, priceEdits)).toBe("");
    expect(getEffectiveMerchantPriceNumber("p-1", "m-grabfood", savedMap, priceEdits)).toBeNull();

    priceEdits = setMerchantPriceEdit(priceEdits, "p-1", "m-grabfood", savedMap, "29.000");
    expect(isMerchantPriceDirty("p-1", "m-grabfood", savedMap, priceEdits)).toBe(true);
    expect(getEffectiveMerchantPriceNumber("p-1", "m-grabfood", savedMap, priceEdits)).toBe(29000);

    priceEdits = setMerchantPriceEdit(priceEdits, "p-1", "m-grabfood", savedMap, "");
    expect(isMerchantPriceDirty("p-1", "m-grabfood", savedMap, priceEdits)).toBe(false);
    expect(priceEdits[priceKey("p-1", "m-grabfood")]).toBeUndefined();

    priceEdits = setMerchantPriceEdit(priceEdits, "p-1", "m-gofood", savedMap, "");
    expect(isMerchantPriceDirty("p-1", "m-gofood", savedMap, priceEdits)).toBe(true);
    expect(getEffectiveMerchantPriceNumber("p-1", "m-gofood", savedMap, priceEdits)).toBeNull();
  });

  it("clears only saved product IDs without wiping unsaved edits on other products (data-loss regression)", () => {
    let productEdits: ProductEditsMap = {};
    productEdits = setProductFieldEdit(productEdits, ROWS[0], "base_price", "25.000");
    productEdits = setProductFieldEdit(productEdits, ROWS[1], "base_price", "6.000");

    let priceEdits: PriceEditsMap = {};
    priceEdits = setMerchantPriceEdit(priceEdits, "p-1", "m-gofood", savedMap, "32.000");
    priceEdits = setMerchantPriceEdit(priceEdits, "p-2", "m-gofood", savedMap, "7.000");

    const cleared = clearProductEditsForIds(productEdits, priceEdits, ["p-1"]);
    expect(cleared.productEdits["p-1"]).toBeUndefined();
    expect(cleared.priceEdits[priceKey("p-1", "m-gofood")]).toBeUndefined();
    expect(cleared.productEdits["p-2"]?.base_price).toBe("6000");
    expect(cleared.priceEdits[priceKey("p-2", "m-gofood")]).toBe("7000");
  });

  it("computes dirty product IDs, dirty cell counts, and minimal bulk save payloads", () => {
    let productEdits: ProductEditsMap = {};
    productEdits = setProductFieldEdit(productEdits, ROWS[0], "hpp", "13.000");

    let priceEdits: PriceEditsMap = {};
    priceEdits = setMerchantPriceEdit(priceEdits, "p-1", "m-gofood", savedMap, "");
    priceEdits = setMerchantPriceEdit(priceEdits, "p-2", "m-grabfood", savedMap, "7.000");

    expect(computeDirtyProductIds(ROWS, MERCHANTS, savedMap, productEdits, priceEdits)).toEqual([
      "p-1",
      "p-2",
    ]);
    expect(countDirtyCells(ROWS, MERCHANTS, savedMap, productEdits, priceEdits)).toBe(3);

    expect(
      buildBulkSavePayload(["p-1"], ROWS, MERCHANTS, savedMap, productEdits, priceEdits),
    ).toEqual({
      products: [{ id: "p-1", hpp: 13000, base_price: 23000 }],
      prices: [{ product_variant_id: "p-1", food_merchant_id: "m-gofood", price: null }],
    });

    expect(
      buildBulkSavePayload(["p-2"], ROWS, MERCHANTS, savedMap, productEdits, priceEdits),
    ).toEqual({
      products: [],
      prices: [{ product_variant_id: "p-2", food_merchant_id: "m-grabfood", price: 7000 }],
    });
  });
});

describe("bulk adjustment preview and apply", () => {
  const savedMap = buildSavedPriceMap(PRICES);

  it("reflects unsaved inline base_price and priceEdits and prunes edits matching saved values", () => {
    const productEdits = setProductFieldEdit({}, ROWS[0], "base_price", "25.000");
    const priceEdits = setMerchantPriceEdit({}, "p-2", "m-gofood", savedMap, "6.000");

    const preview = buildBulkAdjustmentPreview({
      rows: ROWS,
      merchantId: "m-gofood",
      savedPriceMap: savedMap,
      productEdits,
      priceEdits,
      source: "base_price",
      mode: "percent_add",
      amount: 20,
      rounding: "500",
    });

    expect(preview).toEqual([
      {
        productId: "p-1",
        name: "Ayam Geprek",
        effectiveBasePrice: 25000,
        before: 30000,
        after: 30000,
        delta: 0,
        changed: false,
      },
      {
        productId: "p-2",
        name: "Es Teh Manis",
        effectiveBasePrice: 5000,
        before: 6000,
        after: 6000,
        delta: 0,
        changed: false,
      },
      {
        productId: "p-3",
        name: "Nasi Uduk",
        effectiveBasePrice: 15000,
        before: 18000,
        after: 18000,
        delta: 0,
        changed: false,
      },
    ]);

    const resetPreview = buildBulkAdjustmentPreview({
      rows: [ROWS[0], ROWS[1]],
      merchantId: "m-gofood",
      savedPriceMap: savedMap,
      productEdits,
      priceEdits,
      source: "reset_fallback",
      mode: "percent_add",
      amount: 0,
      rounding: "none",
    });

    const applied = applyBulkAdjustmentToPriceEdits(
      priceEdits,
      "m-gofood",
      resetPreview,
      savedMap,
    );
    expect(applied[priceKey("p-1", "m-gofood")]).toBe("");
    expect(applied[priceKey("p-2", "m-gofood")]).toBeUndefined();
  });
});
