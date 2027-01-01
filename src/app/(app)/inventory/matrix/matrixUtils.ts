import { sanitizeExcelCell } from "@/lib/exportSecurity";

export type InvMatrixRow = {
  product_id: string;
  sku: string;
  product_name: string;
  unit: string;
  is_perishable: boolean;
  location_id: string;
  location_code: string | null;
  location_name: string;
  opening: number;
  produced_in: number;
  entered_in: number;
  transfer_in: number;
  transfer_out: number;
  sold: number;
  expired_out: number;
  damage_out: number;
  adjustment_in: number;
  adjustment_out: number;
  closing: number;
  compliment_out: number;
  tester_out: number;
  transfer_loss: number;
};

export type MatrixCellKind =
  | "in"
  | "transfer_in"
  | "transfer_out"
  | "transfer_loss"
  | "sold"
  | "disposal"
  | "adjustment_out";

export type MatrixDrilldownItem = {
  movement_id: string;
  occurred_at: string;
  movement_type: string;
  quantity: number;
  batch_id: string | null;
  produced_at: string | null;
  reference_type: string | null;
  notes: string | null;
  actor_name: string | null;
};

export const MOVEMENT_TYPE_LABELS: Record<string, string> = {
  production_in: "Produksi",
  entry_in: "Stok Masuk",
  transfer_in: "Transfer Masuk",
  transfer_out: "Transfer Keluar",
  transfer_loss: "Susut Transfer",
  sale_out: "Penjualan",
  sale_void: "Void Penjualan",
  expired_out: "Expired",
  damage_out: "Rusak",
  compliment_out: "Compliment",
  tester_out: "Tester",
  adjustment_in: "Koreksi (+)",
  adjustment_out: "Koreksi (-)",
};

export const MATRIX_KIND_LABELS: Record<MatrixCellKind, string> = {
  in: "Stok Masuk / Koreksi (+)",
  transfer_in: "Transfer Masuk",
  transfer_out: "Transfer Keluar",
  transfer_loss: "Susut Transfer",
  sold: "Penjualan (Net)",
  disposal: "Disposal",
  adjustment_out: "Koreksi (-)",
};

export function computeMatrixTotals(rows: InvMatrixRow[]) {
  return rows.reduce(
    (acc, r) => ({
      opening: acc.opening + r.opening,
      inbound: acc.inbound + r.produced_in + r.entered_in + r.adjustment_in,
      transferIn: acc.transferIn + r.transfer_in,
      transferOut: acc.transferOut + r.transfer_out,
      transferLoss: acc.transferLoss + r.transfer_loss,
      sold: acc.sold + r.sold,
      disposal:
        acc.disposal +
        r.expired_out +
        r.damage_out +
        r.compliment_out +
        r.tester_out,
      adjustmentOut: acc.adjustmentOut + r.adjustment_out,
      closing: acc.closing + r.closing,
    }),
    {
      opening: 0,
      inbound: 0,
      transferIn: 0,
      transferOut: 0,
      transferLoss: 0,
      sold: 0,
      disposal: 0,
      adjustmentOut: 0,
      closing: 0,
    },
  );
}

function csvEscape(cell: string | number): string {
  const s = String(cell);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildMatrixCsv(rows: InvMatrixRow[], dateKey: string): string {
  const headers = [
    "Tanggal",
    "SKU",
    "Produk",
    "Satuan",
    "Lokasi",
    "Awal",
    "Masuk",
    "Transfer In",
    "Transfer Out",
    "Susut Transit",
    "Terjual (Net)",
    "Expired",
    "Rusak",
    "Compliment",
    "Tester",
    "Koreksi (-)",
    "Akhir",
  ];
  const lines = [headers.map((h) => csvEscape(h)).join(",")];
  for (const r of rows) {
    const locLabel = r.location_code
      ? `${r.location_code} - ${r.location_name}`
      : r.location_name;
    const cells = [
      dateKey,
      r.sku,
      r.product_name,
      r.unit,
      locLabel,
      r.opening,
      r.produced_in + r.entered_in + r.adjustment_in,
      r.transfer_in,
      r.transfer_out,
      r.transfer_loss,
      r.sold,
      r.expired_out,
      r.damage_out,
      r.compliment_out,
      r.tester_out,
      r.adjustment_out,
      r.closing,
    ].map((v) => csvEscape(sanitizeExcelCell(v)));
    lines.push(cells.join(","));
  }
  return `\uFEFF${lines.join("\r\n")}`;
}
