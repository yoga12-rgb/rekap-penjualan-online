import { isoToWIBDateKey } from "@/lib/date";
import type { InvActiveBatchRow } from "../inventoryData";

export type InvSaleType = "regular" | "preorder_corporate" | "clearance";

export const SALE_TYPE_LABELS: Record<InvSaleType, string> = {
  regular: "Reguler",
  preorder_corporate: "Pre-Order / Corp",
  clearance: "Clearance",
};

export type SaleCartSplit = {
  batch_id: string | null;
  quantity: number;
};

export type SaleCartItem = {
  product_id: string;
  splits: SaleCartSplit[];
};

export type SaleRpcItem = {
  product_id: string;
  quantity: number;
  override_batch_id: string | null;
  discount_percent?: number;
};

export type SaleHistoryItemSummary = {
  product_id: string;
  product_name: string;
  unit: string;
  quantity: number;
};

export type SaleHistoryRow = {
  id: string;
  location_id: string;
  location_name: string;
  location_code: string | null;
  occurred_at: string;
  notes: string | null;
  sale_type: InvSaleType;
  discount_percent: number;
  created_by: string | null;
  created_by_name: string | null;
  voided_at: string | null;
  voided_by_name: string | null;
  void_reason: string | null;
  items: SaleHistoryItemSummary[];
};

export type PartitionedProductBatches = {
  sellableBatches: InvActiveBatchRow[];
  expiredBatches: InvActiveBatchRow[];
  sellableQty: number;
  expiredQty: number;
  nearestExpiringBatch: InvActiveBatchRow | null;
};

export function compareBatchesFefo(
  a: Pick<InvActiveBatchRow, "expires_at" | "produced_at" | "id">,
  b: Pick<InvActiveBatchRow, "expires_at" | "produced_at" | "id">,
): number {
  const aExp = a.expires_at ? Date.parse(a.expires_at) : Number.POSITIVE_INFINITY;
  const bExp = b.expires_at ? Date.parse(b.expires_at) : Number.POSITIVE_INFINITY;
  if (aExp !== bExp) return aExp - bExp;
  const aProd = Date.parse(a.produced_at);
  const bProd = Date.parse(b.produced_at);
  if (aProd !== bProd) return aProd - bProd;
  return a.id.localeCompare(b.id);
}

export function partitionProductBatches(
  batches: InvActiveBatchRow[],
  nowMs: number = Date.now(),
): PartitionedProductBatches {
  const sellableBatches: InvActiveBatchRow[] = [];
  const expiredBatches: InvActiveBatchRow[] = [];
  let sellableQty = 0;
  let expiredQty = 0;

  for (const batch of batches) {
    if (batch.remaining_qty <= 0) continue;
    const expMs = batch.expires_at ? Date.parse(batch.expires_at) : Number.POSITIVE_INFINITY;
    if (Number.isFinite(expMs) && expMs <= nowMs) {
      expiredBatches.push(batch);
      expiredQty += batch.remaining_qty;
    } else {
      sellableBatches.push(batch);
      sellableQty += batch.remaining_qty;
    }
  }

  sellableBatches.sort(compareBatchesFefo);
  expiredBatches.sort(compareBatchesFefo);

  const nearestExpiringBatch =
    sellableBatches.find((b) => Boolean(b.expires_at)) ?? null;

  return {
    sellableBatches,
    expiredBatches,
    sellableQty,
    expiredQty,
    nearestExpiringBatch,
  };
}

export function getCartItemTotalQty(item: SaleCartItem): number {
  return item.splits.reduce((sum, s) => sum + s.quantity, 0);
}

export function buildSalePayloadFromCart(cart: SaleCartItem[]): SaleRpcItem[] {
  const items: SaleRpcItem[] = [];
  for (const item of cart) {
    for (const split of item.splits) {
      if (split.quantity > 0) {
        items.push({
          product_id: item.product_id,
          quantity: split.quantity,
          override_batch_id: split.batch_id,
        });
      }
    }
  }
  return items;
}

export function validateCartAgainstStock(
  cart: SaleCartItem[],
  sellableByProduct: Map<string, number>,
  batchRemainingById: Map<string, number>,
): string | null {
  if (cart.length === 0) return "Keranjang masih kosong.";
  for (const item of cart) {
    const total = getCartItemTotalQty(item);
    if (total <= 0) return "Ada item dengan kuantitas 0.";
    const available = sellableByProduct.get(item.product_id) ?? 0;
    if (total > available) {
      return `Stok layak jual tidak mencukupi (tersedia ${available}, diminta ${total}).`;
    }
    for (const split of item.splits) {
      if (!Number.isInteger(split.quantity) || split.quantity < 1) {
        return "Kuantitas setiap baris harus bilangan bulat minimal 1.";
      }
      if (split.batch_id) {
        const rem = batchRemainingById.get(split.batch_id) ?? 0;
        if (split.quantity > rem) {
          return `Qty melebihi sisa batch (${rem} unit).`;
        }
      }
    }
  }
  return null;
}

export function getRecommendedClearanceDiscount(
  cart: SaleCartItem[],
  productsById: Map<string, { expiry_discount_percent?: number | null }>,
): number {
  let maxDiscount = 0;
  for (const item of cart) {
    if (getCartItemTotalQty(item) <= 0) continue;
    const d = Number(
      productsById.get(item.product_id)?.expiry_discount_percent ?? 0,
    );
    if (Number.isFinite(d) && d > maxDiscount) {
      maxDiscount = Math.min(100, d);
    }
  }
  return maxDiscount;
}

export function canVoidSale(
  sale: Pick<SaleHistoryRow, "created_by" | "location_id" | "occurred_at" | "voided_at">,
  actor: {
    userId: string;
    isAdmin: boolean;
    myOutletId: string | null;
    todayWibKey: string;
  },
): boolean {
  if (sale.voided_at) return false;
  if (actor.isAdmin) return true;
  if (!actor.myOutletId) return false;
  if (sale.created_by !== actor.userId) return false;
  if (sale.location_id !== actor.myOutletId) return false;
  return isoToWIBDateKey(sale.occurred_at) === actor.todayWibKey;
}
