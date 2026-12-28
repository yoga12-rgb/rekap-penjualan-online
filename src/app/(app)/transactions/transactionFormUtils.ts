import { isoToWIBLocalInput } from "@/lib/date";
import type { TransactionGroup, TransactionVariant } from "./transactionData";

export type OrderFormItem = {
  key: number;
  id?: string;
  product_variant_id: string;
  qty: number;
  initial_price: string;
};

export type OrderCreateSeed = {
  outletId: string;
  orderNumber: string;
  merchantId: string;
  date: string;
  netIncome: string;
  isFake: boolean;
  companyExpense: string;
  items: OrderFormItem[];
};

export type EditOrderSnapshot = {
  outletId: string;
  orderNumber: string;
  merchantId: string;
  date: string;
  netIncome: string;
  isFake: boolean;
  companyExpense: string;
  items: Array<{
    product_variant_id: string;
    qty: number;
    initial_price: string;
  }>;
};

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

export function formatNumberInput(value: string | number): string {
  const digits = onlyDigits(String(value));
  return digits ? Number(digits).toLocaleString("id-ID") : "";
}

export function parseNumberInput(value: string): number {
  const digits = onlyDigits(value);
  return digits ? Number(digits) : 0;
}

export function getMerchantVariantPrice(
  variants: TransactionVariant[],
  variantId: string,
  merchantId: string,
): number {
  const variant = variants.find((item) => item.id === variantId);
  if (!variant) return 0;
  const merchantPrice = variant.product_variant_prices?.find(
    (price) => price.food_merchant_id === merchantId,
  );
  return Number(merchantPrice?.price ?? variant.base_price);
}

export function buildDuplicateOrderSeed(
  group: TransactionGroup,
  role: "super_admin" | "kasir",
  myOutletId: string | null,
  variants: TransactionVariant[],
  nowIso: string,
): OrderCreateSeed {
  const firstRow = group.rows[0];
  const merchantId = firstRow?.food_merchant_id ?? "";
  const outletId =
    role === "kasir" ? (myOutletId ?? "") : (firstRow?.outlet_id ?? "");

  const items: OrderFormItem[] =
    group.rows.length > 0
      ? group.rows.map((row, idx) => {
          const matchedVariant = variants.find(
            (item) => item.id === row.product_variant_id,
          );
          const resolvedPrice = matchedVariant
            ? getMerchantVariantPrice(
                variants,
                row.product_variant_id,
                merchantId,
              )
            : row.initial_price;
          return {
            key: idx + 1,
            product_variant_id: row.product_variant_id,
            qty: Number(row.qty) >= 1 ? Number(row.qty) : 1,
            initial_price: formatNumberInput(resolvedPrice),
          };
        })
      : [{ key: 1, product_variant_id: "", qty: 1, initial_price: "" }];

  return {
    outletId,
    orderNumber: "",
    merchantId,
    date: isoToWIBLocalInput(nowIso),
    netIncome: group.net > 0 ? formatNumberInput(group.net) : "",
    isFake: Boolean(group.is_fake),
    companyExpense:
      group.is_fake && group.company_expense > 0
        ? formatNumberInput(group.company_expense)
        : "",
    items,
  };
}

export function buildSaveAndNewResetState(
  current: { outletId: string; merchantId: string; date: string },
  nextKey: number,
): OrderCreateSeed {
  return {
    outletId: current.outletId,
    merchantId: current.merchantId,
    date: current.date,
    orderNumber: "",
    netIncome: "",
    isFake: false,
    companyExpense: "",
    items: [{ key: nextKey, product_variant_id: "", qty: 1, initial_price: "" }],
  };
}

export function isCreateOrderDirty(
  draft: {
    orderNumber: string;
    merchantId: string;
    netIncome: string;
    companyExpense: string;
    items: Array<{
      product_variant_id: string;
      qty: number;
      initial_price: string;
    }>;
  },
  retainedMerchantId?: string | null,
): boolean {
  if (draft.orderNumber.trim()) return true;
  if (draft.netIncome.trim()) return true;
  if (draft.companyExpense.trim()) return true;
  if (draft.merchantId && draft.merchantId !== (retainedMerchantId ?? "")) {
    return true;
  }
  return draft.items.some(
    (item) =>
      Boolean(item.product_variant_id) ||
      Number(item.qty) > 1 ||
      item.initial_price.trim().length > 0,
  );
}

export function splitFeeProportional(
  items: { gross: number }[],
  totalFee: number,
): number[] {
  const totalGross = items.reduce((a, b) => a + b.gross, 0);
  if (totalGross <= 0 || totalFee <= 0) return items.map(() => 0);
  const raw = items.map((i) => Math.round((i.gross / totalGross) * totalFee));
  const diff = totalFee - raw.reduce((a, b) => a + b, 0);
  if (diff !== 0) {
    let idx = 0;
    let max = -1;
    items.forEach((it, i) => {
      if (it.gross > max) {
        max = it.gross;
        idx = i;
      }
    });
    raw[idx] += diff;
  }
  return raw;
}

export function isEditOrderDirty(
  initial: EditOrderSnapshot,
  current: EditOrderSnapshot,
): boolean {
  if (initial.outletId !== current.outletId) return true;
  if (initial.orderNumber.trim() !== current.orderNumber.trim()) return true;
  if (initial.merchantId !== current.merchantId) return true;
  if (initial.date !== current.date) return true;
  if (initial.netIncome !== current.netIncome) return true;
  if (initial.isFake !== current.isFake) return true;
  if (initial.companyExpense !== current.companyExpense) return true;
  if (initial.items.length !== current.items.length) return true;
  return initial.items.some((item, idx) => {
    const next = current.items[idx];
    return (
      !next ||
      item.product_variant_id !== next.product_variant_id ||
      item.qty !== next.qty ||
      item.initial_price !== next.initial_price
    );
  });
}
