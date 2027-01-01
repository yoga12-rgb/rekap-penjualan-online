export type PlanVsActualRow = {
  productId: string;
  sku: string;
  productName: string;
  unit: string;
  plannedQty: number;
  producedQty: number;
  shippedQty: number;
  remainingProQty: number;
  fulfillmentPct: number;
};

export function computePlanVsActualRows(
  products: ReadonlyArray<{
    id: string;
    sku: string;
    name: string;
    unit: string;
    plannedQty: number;
  }>,
  producedByProduct: Record<string, number>,
  shippedOutByProduct: Record<string, number>,
  proStockByProduct: Record<string, number>,
): {
  rows: PlanVsActualRow[];
  totals: {
    planned: number;
    produced: number;
    shipped: number;
    remainingPro: number;
    fulfillmentPct: number;
  };
} {
  const rows: PlanVsActualRow[] = products
    .map((p) => {
      const plannedQty = Math.max(0, Math.round(p.plannedQty));
      const producedQty = Math.max(0, Math.round(producedByProduct[p.id] ?? 0));
      const shippedQty = Math.max(0, Math.round(shippedOutByProduct[p.id] ?? 0));
      const remainingProQty = Math.max(
        0,
        Math.round(proStockByProduct[p.id] ?? 0),
      );
      const fulfillmentPct =
        plannedQty > 0 ? Math.round((producedQty / plannedQty) * 100) : producedQty > 0 ? 100 : 0;
      return {
        productId: p.id,
        sku: p.sku,
        productName: p.name,
        unit: p.unit,
        plannedQty,
        producedQty,
        shippedQty,
        remainingProQty,
        fulfillmentPct,
      };
    })
    .filter(
      (r) =>
        r.plannedQty > 0 ||
        r.producedQty > 0 ||
        r.shippedQty > 0 ||
        r.remainingProQty > 0,
    );

  const planned = rows.reduce((s, r) => s + r.plannedQty, 0);
  const produced = rows.reduce((s, r) => s + r.producedQty, 0);
  const shipped = rows.reduce((s, r) => s + r.shippedQty, 0);
  const remainingPro = rows.reduce((s, r) => s + r.remainingProQty, 0);
  const fulfillmentPct =
    planned > 0 ? Math.round((produced / planned) * 100) : produced > 0 ? 100 : 0;

  return {
    rows,
    totals: { planned, produced, shipped, remainingPro, fulfillmentPct },
  };
}
