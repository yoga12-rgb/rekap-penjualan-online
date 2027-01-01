export type InvCategory = {
  id: string;
  code: string;
  name: string;
  icon: string | null;
  color: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
};

export type InvProduct = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  category_id: string | null;
  category_name: string | null;
  category_color: string | null;
  variant_id: string | null;
  variant_name: string | null;
  is_perishable: boolean;
  default_shelf_life_hours: number | null;
  expiry_warning_hours: number;
  expiry_discount_percent: number;
  min_stock: number;
  sort_order: number;
  is_active: boolean;
  created_at: string;
};

export type InvStockSummaryRow = {
  product_id: string;
  sku: string;
  product_name: string;
  unit: string;
  is_perishable: boolean;
  location_id: string;
  location_code: string | null;
  location_name: string;
  location_type: "central_kitchen" | "outlet";
  total_qty: number;
  active_batches: number;
  nearest_expiry: string | null;
  oldest_produced_at: string;
  category_id: string | null;
  category_name: string | null;
  category_color: string | null;
  min_stock: number;
  expiry_warning_hours: number;
  expiry_discount_percent: number;
  sort_order: number;
};

export type InvInitialStockRowDraft = {
  location_id: string;
  product_id: string;
  quantity: string;
  produced_at: string;
  expires_at: string;
  notes: string;
};

export type InvInitialStockRpcItem = {
  location_id: string;
  product_id: string;
  quantity: number;
  produced_at: string | null;
  expires_at: string | null;
  notes: string | null;
};

export type BatchExpiryStatus = "expired" | "warning" | "ok" | "none";

export function normalizeSkuOrCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function parseWibDateTimeToIso(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let local = "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    local = `${trimmed}T00:00:00+07:00`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    local = `${trimmed}:00+07:00`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    local = `${trimmed}+07:00`;
  } else {
    return null;
  }

  const ms = Date.parse(local);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function computeExpiryWibLocal(
  producedDateOrLocal: string,
  shelfLifeHours: number,
): string {
  if (!Number.isFinite(shelfLifeHours) || shelfLifeHours <= 0) return "";
  const iso = parseWibDateTimeToIso(producedDateOrLocal);
  if (!iso) return "";

  const targetMs = Date.parse(iso) + shelfLifeHours * 60 * 60 * 1000;
  // Geser ke WIB (+07:00) lalu format YYYY-MM-DDTHH:MM deterministik tanpa timezone lokal
  const wib = new Date(targetMs + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const d = String(wib.getUTCDate()).padStart(2, "0");
  const hh = String(wib.getUTCHours()).padStart(2, "0");
  const mm = String(wib.getUTCMinutes()).padStart(2, "0");
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export function getBatchExpiryStatus(
  nearestExpiryIso: string | null,
  warningHours: number,
  nowMs: number = Date.now(),
): BatchExpiryStatus {
  if (!nearestExpiryIso) return "none";
  const expMs = Date.parse(nearestExpiryIso);
  if (!Number.isFinite(expMs)) return "none";
  if (expMs <= nowMs) return "expired";
  const thresholdMs = Math.max(0, warningHours) * 60 * 60 * 1000;
  if (expMs - nowMs <= thresholdMs) return "warning";
  return "ok";
}

export function isLowStock(totalQty: number, minStock: number): boolean {
  return minStock > 0 && totalQty <= minStock;
}

export function validateInitialStockRows(
  rows: InvInitialStockRowDraft[],
  productById: Map<string, Pick<InvProduct, "is_perishable" | "default_shelf_life_hours">>,
): Array<string | null> {
  return rows.map((row) => {
    if (!row.location_id) return "Pilih lokasi";
    if (!row.product_id) return "Pilih produk";
    const product = productById.get(row.product_id);
    if (!product) return "Produk tidak ditemukan";

    const qtyNum = Number(row.quantity);
    if (!row.quantity.trim() || !Number.isFinite(qtyNum) || qtyNum <= 0) {
      return "Qty minimal 1";
    }
    if (!Number.isInteger(qtyNum)) return "Qty harus bilangan bulat";

    const producedIso = row.produced_at
      ? parseWibDateTimeToIso(row.produced_at)
      : null;
    if (product.is_perishable && !producedIso) {
      return "Tanggal produksi wajib untuk produk perishable";
    }
    if (
      product.is_perishable &&
      !product.default_shelf_life_hours &&
      !row.expires_at.trim()
    ) {
      return "Tanggal kedaluwarsa wajib diisi";
    }
    if (product.is_perishable && row.expires_at.trim()) {
      const expIso = parseWibDateTimeToIso(row.expires_at);
      if (!expIso) return "Format kedaluwarsa tidak valid";
      if (producedIso && Date.parse(expIso) <= Date.parse(producedIso)) {
        return "Kedaluwarsa harus setelah tanggal produksi";
      }
    }
    return null;
  });
}

export type InvActiveBatchRow = {
  id: string;
  product_id: string;
  location_id: string;
  produced_at: string;
  expires_at: string | null;
  initial_qty: number;
  remaining_qty: number;
  notes: string | null;
};

export type InvExpiringBatchAlert = {
  batchId: string;
  productId: string;
  sku: string;
  productName: string;
  unit: string;
  locationId: string;
  locationLabel: string;
  remainingQty: number;
  expiresAt: string;
  hoursLeft: number;
  discountPercent: number;
};

export type InvLowStockAlert = {
  key: string;
  productId: string;
  sku: string;
  productName: string;
  unit: string;
  locationId: string;
  locationLabel: string;
  qty: number;
  minStock: number;
};

export type DashboardInventoryAlertSummary = {
  expiredCount: number;
  expiringCount: number;
  lowStockCount: number;
  pendingTransfersCount: number;
};

export function hoursUntilIso(
  targetIso: string,
  nowMs: number = Date.now(),
): number {
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs)) return Number.POSITIVE_INFINITY;
  return (targetMs - nowMs) / (60 * 60 * 1000);
}

export function formatHoursLeftLabel(hoursLeft: number): string {
  if (!Number.isFinite(hoursLeft)) return "-";
  if (hoursLeft <= 0) return "Sudah expired";
  if (hoursLeft < 1) return "< 1 jam lagi";
  if (hoursLeft >= 48) {
    return `Sisa ${Math.floor(hoursLeft / 24)} hari`;
  }
  return `Sisa ${Math.ceil(hoursLeft)} jam`;
}

export function computeExpiringBatchAlerts(
  batches: Array<Pick<InvActiveBatchRow, "id" | "product_id" | "location_id" | "remaining_qty" | "expires_at">>,
  productsById: Map<
    string,
    Pick<
      InvProduct,
      | "id"
      | "sku"
      | "name"
      | "unit"
      | "is_perishable"
      | "is_active"
      | "expiry_warning_hours"
      | "expiry_discount_percent"
    >
  >,
  locationsById: Map<
    string,
    { id: string; code: string | null; name: string; is_active: boolean }
  >,
  nowMs: number = Date.now(),
): InvExpiringBatchAlert[] {
  const alerts: InvExpiringBatchAlert[] = [];
  for (const batch of batches) {
    if (batch.remaining_qty <= 0 || !batch.expires_at) continue;
    const product = productsById.get(batch.product_id);
    if (!product || !product.is_active || !product.is_perishable) continue;
    const location = locationsById.get(batch.location_id);
    if (!location || !location.is_active) continue;

    const hoursLeft = hoursUntilIso(batch.expires_at, nowMs);
    if (hoursLeft <= Number(product.expiry_warning_hours ?? 24)) {
      alerts.push({
        batchId: batch.id,
        productId: product.id,
        sku: product.sku,
        productName: product.name,
        unit: product.unit,
        locationId: location.id,
        locationLabel: location.code
          ? `${location.code} · ${location.name}`
          : location.name,
        remainingQty: batch.remaining_qty,
        expiresAt: batch.expires_at,
        hoursLeft,
        discountPercent: Number(product.expiry_discount_percent ?? 0),
      });
    }
  }
  alerts.sort((a, b) => a.hoursLeft - b.hoursLeft);
  return alerts;
}

export function computeLowStockAlerts(
  stockRows: Array<
    Pick<InvStockSummaryRow, "product_id" | "location_id" | "total_qty">
  >,
  activeProducts: Array<
    Pick<InvProduct, "id" | "sku" | "name" | "unit" | "min_stock" | "is_active">
  >,
  targetLocations: Array<{ id: string; code: string | null; name: string }>,
): InvLowStockAlert[] {
  const minProducts = activeProducts.filter(
    (p) => p.is_active && Number(p.min_stock ?? 0) > 0,
  );
  if (minProducts.length === 0 || targetLocations.length === 0) return [];

  const qtyByCell = new Map<string, number>();
  for (const row of stockRows) {
    qtyByCell.set(`${row.product_id}:${row.location_id}`, row.total_qty);
  }

  const alerts: InvLowStockAlert[] = [];
  for (const product of minProducts) {
    const minStock = Number(product.min_stock);
    for (const loc of targetLocations) {
      const qty = qtyByCell.get(`${product.id}:${loc.id}`) ?? 0;
      if (qty <= minStock) {
        alerts.push({
          key: `${product.id}:${loc.id}`,
          productId: product.id,
          sku: product.sku,
          productName: product.name,
          unit: product.unit,
          locationId: loc.id,
          locationLabel: loc.code ? `${loc.code} · ${loc.name}` : loc.name,
          qty,
          minStock,
        });
      }
    }
  }

  alerts.sort((a, b) => {
    const ratioA = a.qty / Math.max(a.minStock, 1);
    const ratioB = b.qty / Math.max(b.minStock, 1);
    if (ratioA !== ratioB) return ratioA - ratioB;
    return a.productName.localeCompare(b.productName, "id");
  });
  return alerts;
}

export function formatShelfLifeLabel(hours: number | null): string {
  if (!hours || hours <= 0) return "-";
  if (hours >= 720 && hours % 720 === 0) {
    return `${hours / 720} bln`;
  }
  if (hours >= 24 && hours % 24 === 0) {
    return `${hours / 24} hari`;
  }
  return `${hours} jam`;
}

export type InvRebalancingSuggestion = {
  key: string;
  productId: string;
  sku: string;
  productName: string;
  unit: string;
  fromLocationId: string;
  fromLabel: string;
  fromQty: number;
  fromExpiringSoon: boolean;
  toLocationId: string;
  toLabel: string;
  toQty: number;
  suggestedQty: number;
  estSavedValueRp?: number;
};

export function computeRebalancingSuggestions(
  stockRows: ReadonlyArray<
    Pick<InvStockSummaryRow, "product_id" | "location_id" | "total_qty">
  >,
  batches: ReadonlyArray<
    Pick<InvActiveBatchRow, "product_id" | "location_id" | "remaining_qty" | "expires_at">
  >,
  productsById: Map<
    string,
    Pick<InvProduct, "id" | "sku" | "name" | "unit" | "min_stock" | "is_active" | "is_perishable">
  >,
  outlets: ReadonlyArray<{
    id: string;
    code: string | null;
    name: string;
    location_type: "central_kitchen" | "outlet";
    is_active: boolean;
  }>,
  nowMs: number = Date.now(),
  expiringWindowHours = 36,
  unitHppByProductId?: Map<string, number>,
): InvRebalancingSuggestion[] {
  const retailOutlets = outlets.filter(
    (o) => o.is_active && o.location_type === "outlet",
  );
  if (retailOutlets.length < 2) return [];

  const qtyMap = new Map<string, number>();
  for (const r of stockRows) {
    qtyMap.set(`${r.product_id}:${r.location_id}`, r.total_qty);
  }

  const expiringQtyMap = new Map<string, number>();
  for (const b of batches) {
    if (b.remaining_qty <= 0 || !b.expires_at) continue;
    const hLeft = hoursUntilIso(b.expires_at, nowMs);
    if (hLeft > 0 && hLeft <= expiringWindowHours) {
      const k = `${b.product_id}:${b.location_id}`;
      expiringQtyMap.set(k, (expiringQtyMap.get(k) ?? 0) + b.remaining_qty);
    }
  }

  const suggestions: InvRebalancingSuggestion[] = [];
  const labelOf = (o: { code: string | null; name: string }) =>
    o.code ? `${o.code} · ${o.name}` : o.name;

  for (const prod of productsById.values()) {
    if (!prod.is_active) continue;
    const minStock = Math.max(0, Number(prod.min_stock ?? 0));
    const surplusThreshold = Math.max(4, minStock * 2);

    const deficits = retailOutlets
      .map((o) => ({ outlet: o, qty: qtyMap.get(`${prod.id}:${o.id}`) ?? 0 }))
      .filter((x) => x.qty === 0 || (minStock > 0 && x.qty <= minStock))
      .sort((a, b) => a.qty - b.qty);

    if (deficits.length === 0) continue;

    const donors = retailOutlets
      .map((o) => {
        const qty = qtyMap.get(`${prod.id}:${o.id}`) ?? 0;
        const expiringSoonQty = expiringQtyMap.get(`${prod.id}:${o.id}`) ?? 0;
        return { outlet: o, qty, expiringSoonQty };
      })
      .filter(
        (d) => d.qty >= surplusThreshold || (d.expiringSoonQty >= 2 && d.qty >= 2),
      )
      .sort((a, b) => {
        if (b.expiringSoonQty > 0 !== a.expiringSoonQty > 0) {
          return b.expiringSoonQty > 0 ? 1 : -1;
        }
        return b.qty - a.qty;
      });

    if (donors.length === 0) continue;

    for (const def of deficits) {
      const donor = donors.find((d) => d.outlet.id !== def.outlet.id);
      if (!donor) continue;
      const maxGive = Math.max(1, Math.floor(donor.qty / 2));
      const desired = Math.max(2, (minStock > 0 ? minStock : 2) - def.qty + 1);
      const suggestedQty = Math.min(maxGive, desired);
      if (suggestedQty < 1) continue;

      const unitHpp = unitHppByProductId?.get(prod.id);
      const estSavedValueRp =
        typeof unitHpp === "number" && Number.isFinite(unitHpp) && unitHpp > 0
          ? Math.round(suggestedQty * unitHpp)
          : undefined;

      suggestions.push({
        key: `${prod.id}:${donor.outlet.id}:${def.outlet.id}`,
        productId: prod.id,
        sku: prod.sku,
        productName: prod.name,
        unit: prod.unit,
        fromLocationId: donor.outlet.id,
        fromLabel: labelOf(donor.outlet),
        fromQty: donor.qty,
        fromExpiringSoon: donor.expiringSoonQty > 0,
        toLocationId: def.outlet.id,
        toLabel: labelOf(def.outlet),
        toQty: def.qty,
        suggestedQty,
        ...(estSavedValueRp !== undefined ? { estSavedValueRp } : {}),
      });
    }
  }

  suggestions.sort((a, b) => {
    if (a.fromExpiringSoon !== b.fromExpiringSoon) {
      return a.fromExpiringSoon ? -1 : 1;
    }
    if ((a.toQty === 0) !== (b.toQty === 0)) {
      return a.toQty === 0 ? -1 : 1;
    }
    return b.suggestedQty - a.suggestedQty;
  });

  return suggestions.slice(0, 12);
}
