export type ProductCatalogRow = {
  id: string;
  name: string;
  hpp: number;
  base_price: number;
  created_at: string;
};

export type ProductCatalogMerchant = {
  id: string;
  name: string;
  color?: string | null;
};

export type ProductCatalogPriceRow = {
  product_variant_id: string;
  food_merchant_id: string;
  price: number;
};

export type ProductField = "hpp" | "base_price";

export type ProductFieldEdits = {
  hpp?: string;
  base_price?: string;
};

export type ProductEditsMap = Record<string, ProductFieldEdits>;
export type PriceEditsMap = Record<string, string>;

export type BulkPriceSource = "base_price" | "current_merchant" | "reset_fallback";
export type BulkPriceMode = "fixed_add" | "percent_add";
export type BulkPriceRounding = "none" | "500" | "1000";

export type BulkAdjustmentPreviewRow = {
  productId: string;
  name: string;
  effectiveBasePrice: number;
  before: number | null;
  after: number | null;
  delta: number | null;
  changed: boolean;
};

export type BulkSavePayload = {
  products: Array<{ id: string; hpp: number; base_price: number }>;
  prices: Array<{
    product_variant_id: string;
    food_merchant_id: string;
    price: number | null;
  }>;
};

export function priceKey(productId: string, merchantId: string): string {
  return `${productId}:${merchantId}`;
}

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

export function normalizeDigits(value: string): string {
  const digits = onlyDigits(value);
  return digits ? String(Number(digits)) : "";
}

export function formatNumberInput(value: string | number): string {
  const digits = onlyDigits(String(value));
  return digits ? Number(digits).toLocaleString("id-ID") : "";
}

export function parseNumberInput(value: string): number {
  const digits = onlyDigits(value);
  return digits ? Number(digits) : 0;
}

export function buildSavedPriceMap(
  prices: ProductCatalogPriceRow[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of prices) {
    map.set(
      priceKey(item.product_variant_id, item.food_merchant_id),
      Number(item.price),
    );
  }
  return map;
}

export function getEffectiveProductFieldRaw(
  row: ProductCatalogRow,
  field: ProductField,
  productEdits: ProductEditsMap,
): string {
  const entry = productEdits[row.id];
  if (entry && Object.prototype.hasOwnProperty.call(entry, field)) {
    return entry[field] ?? "";
  }
  return String(Number(row[field] ?? 0));
}

export function getEffectiveProductFieldNumber(
  row: ProductCatalogRow,
  field: ProductField,
  productEdits: ProductEditsMap,
): number {
  return parseNumberInput(getEffectiveProductFieldRaw(row, field, productEdits));
}

export function getEffectiveMerchantPriceRaw(
  productId: string,
  merchantId: string,
  savedPriceMap: Map<string, number>,
  priceEdits: PriceEditsMap,
): string {
  const key = priceKey(productId, merchantId);
  if (Object.prototype.hasOwnProperty.call(priceEdits, key)) {
    return priceEdits[key];
  }
  const saved = savedPriceMap.get(key);
  return saved == null ? "" : String(saved);
}

export function getEffectiveMerchantPriceNumber(
  productId: string,
  merchantId: string,
  savedPriceMap: Map<string, number>,
  priceEdits: PriceEditsMap,
): number | null {
  const raw = getEffectiveMerchantPriceRaw(
    productId,
    merchantId,
    savedPriceMap,
    priceEdits,
  );
  return raw === "" ? null : Number(raw);
}

export function isProductFieldDirty(
  row: ProductCatalogRow,
  field: ProductField,
  productEdits: ProductEditsMap,
): boolean {
  const entry = productEdits[row.id];
  if (!entry || !Object.prototype.hasOwnProperty.call(entry, field)) {
    return false;
  }
  const currentNum = parseNumberInput(entry[field] ?? "");
  const savedNum = Number(row[field] ?? 0);
  return currentNum !== savedNum;
}

export function isMerchantPriceDirty(
  productId: string,
  merchantId: string,
  savedPriceMap: Map<string, number>,
  priceEdits: PriceEditsMap,
): boolean {
  const key = priceKey(productId, merchantId);
  if (!Object.prototype.hasOwnProperty.call(priceEdits, key)) {
    return false;
  }
  const saved = savedPriceMap.get(key);
  const savedStr = saved == null ? "" : String(saved);
  return priceEdits[key] !== savedStr;
}

export function setProductFieldEdit(
  current: ProductEditsMap,
  row: ProductCatalogRow,
  field: ProductField,
  rawInput: string,
): ProductEditsMap {
  const normalized = normalizeDigits(rawInput);
  const savedNum = Number(row[field] ?? 0);
  const matchesSaved = normalized !== "" && Number(normalized) === savedNum;

  const existing = current[row.id];
  if (matchesSaved) {
    if (!existing || !Object.prototype.hasOwnProperty.call(existing, field)) {
      return current;
    }
    const nextRowEdits: ProductFieldEdits = { ...existing };
    delete nextRowEdits[field];
    const next: ProductEditsMap = { ...current };
    if (Object.keys(nextRowEdits).length === 0) {
      delete next[row.id];
    } else {
      next[row.id] = nextRowEdits;
    }
    return next;
  }

  return {
    ...current,
    [row.id]: {
      ...(existing ?? {}),
      [field]: normalized,
    },
  };
}

export function pruneMatchingProductFieldEdit(
  current: ProductEditsMap,
  row: ProductCatalogRow,
  field: ProductField,
): ProductEditsMap {
  const existing = current[row.id];
  if (!existing || !Object.prototype.hasOwnProperty.call(existing, field)) {
    return current;
  }
  if (isProductFieldDirty(row, field, current)) {
    return current;
  }
  const nextRowEdits: ProductFieldEdits = { ...existing };
  delete nextRowEdits[field];
  const next: ProductEditsMap = { ...current };
  if (Object.keys(nextRowEdits).length === 0) {
    delete next[row.id];
  } else {
    next[row.id] = nextRowEdits;
  }
  return next;
}

export function setMerchantPriceEdit(
  current: PriceEditsMap,
  productId: string,
  merchantId: string,
  savedPriceMap: Map<string, number>,
  rawInput: string,
): PriceEditsMap {
  const key = priceKey(productId, merchantId);
  const normalized = normalizeDigits(rawInput);
  const saved = savedPriceMap.get(key);
  const savedStr = saved == null ? "" : String(saved);

  if (normalized === savedStr) {
    if (!Object.prototype.hasOwnProperty.call(current, key)) {
      return current;
    }
    const next = { ...current };
    delete next[key];
    return next;
  }

  return {
    ...current,
    [key]: normalized,
  };
}

export function clearProductEditsForIds(
  productEdits: ProductEditsMap,
  priceEdits: PriceEditsMap,
  productIds: Iterable<string>,
): { productEdits: ProductEditsMap; priceEdits: PriceEditsMap } {
  const idSet = new Set(productIds);
  if (idSet.size === 0) {
    return { productEdits, priceEdits };
  }

  let nextProductEdits = productEdits;
  let productChanged = false;
  for (const id of idSet) {
    if (Object.prototype.hasOwnProperty.call(nextProductEdits, id)) {
      if (!productChanged) {
        nextProductEdits = { ...productEdits };
        productChanged = true;
      }
      delete nextProductEdits[id];
    }
  }

  let nextPriceEdits = priceEdits;
  let priceChanged = false;
  for (const key of Object.keys(priceEdits)) {
    const separatorIdx = key.indexOf(":");
    const productId = separatorIdx === -1 ? key : key.slice(0, separatorIdx);
    if (idSet.has(productId)) {
      if (!priceChanged) {
        nextPriceEdits = { ...priceEdits };
        priceChanged = true;
      }
      delete nextPriceEdits[key];
    }
  }

  return {
    productEdits: nextProductEdits,
    priceEdits: nextPriceEdits,
  };
}

export function computeDirtyProductIds(
  rows: ProductCatalogRow[],
  merchants: ProductCatalogMerchant[],
  savedPriceMap: Map<string, number>,
  productEdits: ProductEditsMap,
  priceEdits: PriceEditsMap,
): string[] {
  const dirtyIds: string[] = [];
  for (const row of rows) {
    const fieldDirty =
      isProductFieldDirty(row, "hpp", productEdits) ||
      isProductFieldDirty(row, "base_price", productEdits);
    const priceDirty =
      !fieldDirty &&
      merchants.some((merchant) =>
        isMerchantPriceDirty(row.id, merchant.id, savedPriceMap, priceEdits),
      );
    if (fieldDirty || priceDirty) {
      dirtyIds.push(row.id);
    }
  }
  return dirtyIds;
}

export function countDirtyCells(
  rows: ProductCatalogRow[],
  merchants: ProductCatalogMerchant[],
  savedPriceMap: Map<string, number>,
  productEdits: ProductEditsMap,
  priceEdits: PriceEditsMap,
): number {
  let total = 0;
  for (const row of rows) {
    if (isProductFieldDirty(row, "hpp", productEdits)) total += 1;
    if (isProductFieldDirty(row, "base_price", productEdits)) total += 1;
    for (const merchant of merchants) {
      if (isMerchantPriceDirty(row.id, merchant.id, savedPriceMap, priceEdits)) {
        total += 1;
      }
    }
  }
  return total;
}

export function buildBulkSavePayload(
  targetProductIds: string[],
  rows: ProductCatalogRow[],
  merchants: ProductCatalogMerchant[],
  savedPriceMap: Map<string, number>,
  productEdits: ProductEditsMap,
  priceEdits: PriceEditsMap,
): BulkSavePayload {
  const rowMap = new Map(rows.map((row) => [row.id, row]));
  const products: BulkSavePayload["products"] = [];
  const prices: BulkSavePayload["prices"] = [];

  for (const productId of targetProductIds) {
    const row = rowMap.get(productId);
    if (!row) continue;

    if (
      isProductFieldDirty(row, "hpp", productEdits) ||
      isProductFieldDirty(row, "base_price", productEdits)
    ) {
      products.push({
        id: row.id,
        hpp: getEffectiveProductFieldNumber(row, "hpp", productEdits),
        base_price: getEffectiveProductFieldNumber(row, "base_price", productEdits),
      });
    }

    for (const merchant of merchants) {
      if (isMerchantPriceDirty(row.id, merchant.id, savedPriceMap, priceEdits)) {
        prices.push({
          product_variant_id: row.id,
          food_merchant_id: merchant.id,
          price: getEffectiveMerchantPriceNumber(
            row.id,
            merchant.id,
            savedPriceMap,
            priceEdits,
          ),
        });
      }
    }
  }

  return { products, prices };
}

export function roundPrice(value: number, rounding: BulkPriceRounding): number {
  const safeValue = Number.isFinite(value) ? Math.max(0, value) : 0;
  if (rounding === "500") {
    return Math.round(safeValue / 500) * 500;
  }
  if (rounding === "1000") {
    return Math.round(safeValue / 1000) * 1000;
  }
  return Math.round(safeValue);
}

export function calculateAdjustedPrice({
  basePrice,
  currentMerchantPrice,
  source,
  mode,
  amount,
  rounding,
}: {
  basePrice: number;
  currentMerchantPrice: number | null;
  source: BulkPriceSource;
  mode: BulkPriceMode;
  amount: number;
  rounding: BulkPriceRounding;
}): number | null {
  if (source === "reset_fallback") {
    return null;
  }
  const safeBase = Number.isFinite(basePrice) ? Math.max(0, basePrice) : 0;
  const origin =
    source === "current_merchant" && currentMerchantPrice != null
      ? Math.max(0, currentMerchantPrice)
      : safeBase;
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const rawResult =
    mode === "percent_add" ? origin * (1 + safeAmount / 100) : origin + safeAmount;
  return roundPrice(rawResult, rounding);
}

export function buildBulkAdjustmentPreview({
  rows,
  merchantId,
  savedPriceMap,
  productEdits,
  priceEdits,
  source,
  mode,
  amount,
  rounding,
}: {
  rows: ProductCatalogRow[];
  merchantId: string;
  savedPriceMap: Map<string, number>;
  productEdits: ProductEditsMap;
  priceEdits: PriceEditsMap;
  source: BulkPriceSource;
  mode: BulkPriceMode;
  amount: number;
  rounding: BulkPriceRounding;
}): BulkAdjustmentPreviewRow[] {
  return rows.map((row) => {
    const effectiveBasePrice = getEffectiveProductFieldNumber(
      row,
      "base_price",
      productEdits,
    );
    const before = getEffectiveMerchantPriceNumber(
      row.id,
      merchantId,
      savedPriceMap,
      priceEdits,
    );
    const after = calculateAdjustedPrice({
      basePrice: effectiveBasePrice,
      currentMerchantPrice: before,
      source,
      mode,
      amount,
      rounding,
    });
    const changed = before !== after;
    const beforeComparable = before ?? effectiveBasePrice;
    const afterComparable = after ?? effectiveBasePrice;
    const delta = afterComparable - beforeComparable;

    return {
      productId: row.id,
      name: row.name,
      effectiveBasePrice,
      before,
      after,
      delta,
      changed,
    };
  });
}

export function applyBulkAdjustmentToPriceEdits(
  current: PriceEditsMap,
  merchantId: string,
  preview: BulkAdjustmentPreviewRow[],
  savedPriceMap: Map<string, number>,
): PriceEditsMap {
  let next = current;
  for (const item of preview) {
    if (!item.changed) continue;
    const raw = item.after == null ? "" : String(item.after);
    next = setMerchantPriceEdit(next, item.productId, merchantId, savedPriceMap, raw);
  }
  return next;
}
