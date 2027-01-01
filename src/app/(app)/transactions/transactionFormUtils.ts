import type { TransactionVariant } from "./transactionData";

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
  isPreorder?: boolean;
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
  isPreorder?: boolean;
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
    isPreorder: false,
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
    isPreorder?: boolean;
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
  if (draft.isPreorder) return true;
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

export type OrderTotalsSummary = {
  gross: number;
  net: number;
  fee: number;
  feePercent: number;
  isNetTooHigh: boolean;
  companyExpenseValue: number;
  burnCost: number;
  isCompanyExpenseTooLow: boolean;
  totalQty: number;
};

export type OrderValidationResult =
  | {
      valid: true;
      gross: number;
      net: number;
      fee: number;
      companyExpense: number;
    }
  | {
      valid: false;
      error: string;
    };

export function parseQtyDigits(raw: string): number | null {
  const digits = onlyDigits(raw);
  if (!digits) return null;
  const parsed = Number(digits);
  if (!Number.isInteger(parsed) || parsed < 1) return null;
  return parsed;
}

export function calculateOrderTotals(
  items: Array<{ qty: number; initial_price: string }>,
  netIncome: string,
  companyExpense: string,
): OrderTotalsSummary {
  const gross = items.reduce(
    (sum, item) => sum + item.qty * parseNumberInput(item.initial_price),
    0,
  );
  const totalQty = items.reduce(
    (sum, item) => sum + (Number.isFinite(item.qty) && item.qty > 0 ? item.qty : 0),
    0,
  );
  const net = parseNumberInput(netIncome);
  const fee = Math.max(gross - net, 0);
  const feePercent = gross > 0 ? (fee / gross) * 100 : 0;
  const companyExpenseValue = parseNumberInput(companyExpense);
  const burnCost = Math.max(companyExpenseValue - net, 0);

  return {
    gross,
    net,
    fee,
    feePercent,
    isNetTooHigh: net > gross,
    companyExpenseValue,
    burnCost,
    isCompanyExpenseTooLow: companyExpenseValue < net,
    totalQty,
  };
}

export function validateOrderFormInput({
  outletId,
  merchantId,
  date,
  netIncome,
  isFake,
  companyExpense,
  items,
}: {
  outletId: string;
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
}): OrderValidationResult {
  if (!outletId.trim()) {
    return { valid: false, error: "Outlet wajib dipilih" };
  }
  if (!merchantId.trim()) {
    return { valid: false, error: "Merchant wajib dipilih" };
  }
  if (!date.trim()) {
    return { valid: false, error: "Tanggal dan waktu wajib diisi" };
  }
  if (items.length === 0) {
    return { valid: false, error: "Minimal 1 item transaksi wajib diisi" };
  }
  for (const item of items) {
    if (!item.product_variant_id.trim()) {
      return { valid: false, error: "Varian wajib diisi pada semua baris" };
    }
    if (!Number.isInteger(item.qty) || item.qty < 1) {
      return { valid: false, error: "Qty harus berupa angka bulat minimal 1" };
    }
    if (parseNumberInput(item.initial_price) < 0) {
      return { valid: false, error: "Harga tidak valid" };
    }
  }
  if (!onlyDigits(netIncome)) {
    return { valid: false, error: "Pendapatan bersih wajib diisi" };
  }

  const totals = calculateOrderTotals(items, netIncome, companyExpense);
  if (totals.isNetTooHigh) {
    return {
      valid: false,
      error: "Pendapatan bersih tidak boleh lebih besar dari total omset",
    };
  }
  if (isFake) {
    if (!onlyDigits(companyExpense)) {
      return {
        valid: false,
        error: "Pengeluaran dana perusahaan wajib diisi untuk Fake Order",
      };
    }
    if (totals.isCompanyExpenseTooLow) {
      return {
        valid: false,
        error:
          "Pengeluaran perusahaan tidak boleh lebih kecil dari pendapatan bersih",
      };
    }
  }

  return {
    valid: true,
    gross: totals.gross,
    net: totals.net,
    fee: totals.fee,
    companyExpense: isFake ? totals.companyExpenseValue : 0,
  };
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
  if (Boolean(initial.isPreorder) !== Boolean(current.isPreorder)) return true;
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
