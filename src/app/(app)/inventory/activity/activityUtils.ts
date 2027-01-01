import { isoToWIBDisplay } from "@/lib/date";
import { sanitizeExcelCell } from "@/lib/exportSecurity";

export type InvMovementType =
  | "production_in"
  | "entry_in"
  | "sale_out"
  | "sale_void"
  | "expired_out"
  | "compliment_out"
  | "tester_out"
  | "damage_out"
  | "adjustment_in"
  | "adjustment_out"
  | "transfer_out"
  | "transfer_in"
  | "transfer_loss";

export type ActivityRow = {
  id: string;
  occurred_at: string;
  movement_type: InvMovementType;
  quantity: number;
  sku: string;
  product_name: string;
  unit: string;
  location_label: string;
  reference_type: string | null;
  notes: string | null;
  actor_name: string | null;
};

export const MOVEMENT_LABEL: Record<InvMovementType, string> = {
  production_in: "Produksi",
  entry_in: "Stok Masuk",
  transfer_in: "Transfer In",
  transfer_out: "Transfer Out",
  transfer_loss: "Susut Transfer",
  sale_out: "Penjualan",
  sale_void: "Void Penjualan",
  expired_out: "Expired",
  damage_out: "Rusak",
  compliment_out: "Compliment",
  tester_out: "Tester",
  adjustment_in: "Adjustment In",
  adjustment_out: "Adjustment Out",
};

export const INV_MOVEMENT_TYPES = Object.keys(
  MOVEMENT_LABEL,
) as InvMovementType[];

const INBOUND_TYPES = new Set<InvMovementType>([
  "production_in",
  "entry_in",
  "transfer_in",
  "sale_void",
  "adjustment_in",
]);

export function isInboundMovement(type: InvMovementType): boolean {
  return INBOUND_TYPES.has(type);
}

export function getMovementLabel(type: string): string {
  return MOVEMENT_LABEL[type as InvMovementType] ?? type;
}

function csvEscape(cell: string | number): string {
  const s = String(cell);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildActivityCsv(rows: ActivityRow[]): string {
  const headers = [
    "Waktu (WIB)",
    "Tipe Mutasi",
    "Arah",
    "Qty",
    "Satuan",
    "SKU",
    "Produk",
    "Lokasi",
    "Petugas",
    "Referensi",
    "Catatan",
  ];
  const lines = [headers.map((h) => csvEscape(h)).join(",")];
  for (const r of rows) {
    const direction = isInboundMovement(r.movement_type) ? "Masuk" : "Keluar";
    const cells = [
      isoToWIBDisplay(r.occurred_at),
      getMovementLabel(r.movement_type),
      direction,
      isInboundMovement(r.movement_type) ? r.quantity : -r.quantity,
      r.unit,
      r.sku,
      r.product_name,
      r.location_label,
      r.actor_name ?? "-",
      r.reference_type ?? "-",
      r.notes ?? "",
    ].map((v) => csvEscape(sanitizeExcelCell(v)));
    lines.push(cells.join(","));
  }
  return `\uFEFF${lines.join("\r\n")}`;
}
