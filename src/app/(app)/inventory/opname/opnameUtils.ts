export type OpnameDraftItemPayload = {
  product_id: string;
  physical_qty: number;
  notes: string | null;
};

export type OpnameDraftSummary = {
  error: string | null;
  items: OpnameDraftItemPayload[];
  changedCount: number;
  surplusUnits: number;
  deficitUnits: number;
};

export function buildOpnameDraftPayload(
  products: Array<{ id: string; name: string }>,
  systemQtyByProduct: Record<string, number>,
  physicalInputs: Record<string, string>,
  noteInputs: Record<string, string>,
): OpnameDraftSummary {
  const items: OpnameDraftItemPayload[] = [];
  let changedCount = 0;
  let surplusUnits = 0;
  let deficitUnits = 0;

  for (const product of products) {
    const raw = (physicalInputs[product.id] ?? "").trim();
    if (raw === "") continue;

    if (!/^\d+$/.test(raw)) {
      return {
        error: `Stok fisik untuk ${product.name} harus bilangan bulat >= 0.`,
        items: [],
        changedCount: 0,
        surplusUnits: 0,
        deficitUnits: 0,
      };
    }

    const physicalQty = Number(raw);
    if (!Number.isSafeInteger(physicalQty) || physicalQty < 0) {
      return {
        error: `Stok fisik untuk ${product.name} tidak valid.`,
        items: [],
        changedCount: 0,
        surplusUnits: 0,
        deficitUnits: 0,
      };
    }

    const systemQty = Number(systemQtyByProduct[product.id] ?? 0);
    const variance = physicalQty - systemQty;
    if (variance !== 0) changedCount += 1;
    if (variance > 0) surplusUnits += variance;
    if (variance < 0) deficitUnits += Math.abs(variance);

    items.push({
      product_id: product.id,
      physical_qty: physicalQty,
      notes: (noteInputs[product.id] ?? "").trim() || null,
    });
  }

  return { error: null, items, changedCount, surplusUnits, deficitUnits };
}
