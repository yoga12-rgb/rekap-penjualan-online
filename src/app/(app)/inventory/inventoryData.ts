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
