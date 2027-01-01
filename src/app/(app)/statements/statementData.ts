import {
  WIB_OFFSET,
  WIB_TZ,
  endOfMonthWIBKey,
  isValidDateKey,
  startOfMonthWIBKey,
} from "@/lib/date";
import {
  getDatePresetRange,
  type StandardDatePresetKey,
} from "@/lib/filterPresets";
import type { GoogleReviewSnapshot } from "@/lib/googleReview";

export type { GoogleReviewSnapshot };

export type StatementTab = "list" | "input" | "report" | "manage";
export type StatementReportSubTab = "category" | "outlet" | "product";
export type StatementStatus = "pending_spv" | "approved" | "rejected";
export type StatementDatePreset = StandardDatePresetKey;

export type StatementCategory = {
  id: string;
  name: string;
  description: string | null;
  color: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
};

export type StatementItem = {
  id: string;
  statement_id: string;
  product_variant_id: string | null;
  product_name: string;
  qty: number;
  unit_hpp?: number;
  total_hpp?: number;
  sort_order: number;
};

export type StatementPhoto = {
  id: string;
  statement_id: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  caption: string | null;
  created_at: string;
};

export type StatementSignatures = {
  cashier_signature_data: string | null;
  spv_signature_data: string | null;
};

export type ProductStatement = {
  id: string;
  statement_number: string;
  outlet_id: string;
  statement_date: string;
  cashier_id?: string | null;
  cashier_name: string;
  division: string;
  category_id: string | null;
  description: string;
  status: StatementStatus;
  cashier_signature_data?: string | null;
  cashier_signed_at: string;
  spv_user_id: string | null;
  spv_name: string | null;
  spv_signature_data?: string | null;
  spv_signed_at: string | null;
  spv_notes: string | null;
  google_review_url?: string | null;
  google_review_normalized_url?: string | null;
  google_review_snapshot?: GoogleReviewSnapshot | null;
  stock_disposal_status?: "none" | "deducted" | "partial" | "skipped";
  stock_disposal_summary?: {
    status?: string;
    movement_type?: string | null;
    total_deducted?: number;
    total_shortage?: number;
    items?: Array<{
      product_id?: string;
      sku?: string;
      name?: string;
      needed?: number;
      deducted?: number;
      shortage?: number;
    }>;
  } | null;
  stock_disposal_at?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  outlets?: { name: string } | null;
  product_statement_categories?: { name: string; color: string } | null;
  product_statement_items?: StatementItem[];
  product_statement_photos?: StatementPhoto[];
};

export type SpvSignatureProfile = {
  user_id: string;
  signer_name: string;
  signature_data: string;
  updated_at: string;
};

export type StatementOutletOption = {
  id: string;
  name: string;
};

export type StatementProductOption = {
  id: string;
  name: string;
};

export type StatementCashierSuggestion = {
  id: string;
  outlet_id: string;
  name: string;
};

export type StatementReportSummary = {
  totalStatements: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  totalQty: number;
  totalEstimatedHpp: number;
};

export type StatementOutletReportRow = {
  outletId: string;
  outletName: string;
  statementsCount: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  totalQty: number;
  totalEstimatedHpp: number;
};

export type StatementCategoryReportRow = {
  categoryId: string | null;
  categoryName: string;
  categoryColor: string;
  statementsCount: number;
  totalQty: number;
  totalEstimatedHpp: number;
};

export type StatementProductReportRow = {
  productName: string;
  statementsCount: number;
  totalQty: number;
  totalEstimatedHpp: number;
};

export type StatementReportData = {
  summary: StatementReportSummary;
  byOutlet: StatementOutletReportRow[];
  byCategory: StatementCategoryReportRow[];
  byProduct: StatementProductReportRow[];
};

export type StatementFilter = {
  tab: StatementTab;
  from: string;
  to: string;
  outlet: string;
  category: string;
  status: string;
  rangeWasReversed?: boolean;
};

export const EMPTY_STATEMENT_REPORT: StatementReportData = {
  summary: {
    totalStatements: 0,
    pendingCount: 0,
    approvedCount: 0,
    rejectedCount: 0,
    totalQty: 0,
    totalEstimatedHpp: 0,
  },
  byOutlet: [],
  byCategory: [],
  byProduct: [],
};

export const MAX_SIGNATURE_DATA_LENGTH = 200_000;
export const MAX_STATEMENT_PHOTOS = 3;

const longDateFormatterID = new Intl.DateTimeFormat("id-ID", {
  timeZone: WIB_TZ,
  day: "numeric",
  month: "long",
  year: "numeric",
});

export function normalizeStatementTab(
  raw?: string | null,
  role: "super_admin" | "kasir" = "super_admin",
): StatementTab {
  if (raw === "list" || raw === "input" || raw === "report") {
    return raw;
  }
  if (raw === "manage" && role === "super_admin") {
    return "manage";
  }
  return role === "kasir" ? "input" : "list";
}

export function normalizeStatementStatus(raw?: string | null): "" | StatementStatus {
  if (raw === "pending_spv" || raw === "approved" || raw === "rejected") {
    return raw;
  }
  return "";
}

export function normalizeStatementReportSubTab(
  raw?: string | null,
): StatementReportSubTab {
  if (raw === "category" || raw === "outlet" || raw === "product") {
    return raw;
  }
  return "category";
}

export function getStatementDefaultRange(): { from: string; to: string } {
  return {
    from: startOfMonthWIBKey(),
    to: endOfMonthWIBKey(),
  };
}

export function getStatementPresetRange(
  preset: StatementDatePreset,
): { from: string; to: string } {
  return getDatePresetRange(preset);
}

export function hasActiveStatementFilter(filter: StatementFilter): boolean {
  const def = getStatementDefaultRange();
  return (
    filter.from !== def.from ||
    filter.to !== def.to ||
    Boolean(filter.outlet) ||
    Boolean(filter.category) ||
    Boolean(filter.status)
  );
}

export function validateSignatureDataUrl(
  dataUrl: string | null | undefined,
): { valid: true; value: string } | { valid: false; error: string } {
  const trimmed = (dataUrl ?? "").trim();
  if (!trimmed) {
    return { valid: false, error: "Tanda tangan wajib diisi" };
  }
  if (!trimmed.startsWith("data:image/png;base64,")) {
    return { valid: false, error: "Format tanda tangan harus gambar PNG" };
  }
  if (trimmed.length <= 100) {
    return { valid: false, error: "Tanda tangan terlalu singkat / kosong" };
  }
  if (trimmed.length > MAX_SIGNATURE_DATA_LENGTH) {
    return { valid: false, error: "Ukuran gambar tanda tangan terlalu besar" };
  }
  return { valid: true, value: trimmed };
}

/** "2026-12-22" -> "22 Desember 2026" (aware WIB). */
export function formatLongDateID(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey || "-";
  return longDateFormatterID.format(new Date(`${dateKey}T00:00:00${WIB_OFFSET}`));
}

/** Format satu baris produk di surat cetak: "Ayam Pedas isi 8 (1)". */
export function formatStatementProductLine(productName: string, qty: number): string {
  const cleanName = productName.trim() || "-";
  const safeQty = Number.isFinite(qty) && qty > 0 ? Math.trunc(qty) : 1;
  return `${cleanName} (${safeQty})`;
}

export function calculateItemsTotalQty(items: Array<{ qty: number }>): number {
  return items.reduce((sum, item) => {
    const q = Number.isFinite(item.qty) && item.qty > 0 ? Math.trunc(item.qty) : 0;
    return sum + q;
  }, 0);
}

export function calculateItemsTotalHpp(
  items: Array<{ qty: number; unit_hpp?: number | null }>,
): number {
  return items.reduce((sum, item) => {
    const q = Number.isFinite(item.qty) && item.qty > 0 ? Math.trunc(item.qty) : 0;
    const hpp = Number(item.unit_hpp ?? 0);
    const safeHpp = Number.isFinite(hpp) && hpp >= 0 ? hpp : 0;
    return sum + q * safeHpp;
  }, 0);
}

export function defaultDivisionForOutlet(outletName: string | null | undefined): string {
  const clean = (outletName ?? "").trim();
  if (!clean) return "Kasir";
  if (/^kasir\b/i.test(clean)) return clean;
  return `Kasir ${clean}`;
}

export function normalizeNameKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function resolveMatchedCashierId(
  cashierName: string,
  outletId: string,
  suggestions: ReadonlyArray<StatementCashierSuggestion>,
): string | null {
  const key = normalizeNameKey(cashierName);
  if (!key || !outletId) return null;
  const matched = suggestions.find(
    (s) => s.outlet_id === outletId && normalizeNameKey(s.name) === key,
  );
  return matched ? matched.id : null;
}

export function statusMeta(status: StatementStatus): {
  label: string;
  shortLabel: string;
  className: string;
} {
  switch (status) {
    case "approved":
      return {
        label: "Disetujui SPV",
        shortLabel: "Disetujui",
        className:
          "border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/50 dark:text-emerald-200",
      };
    case "rejected":
      return {
        label: "Ditolak SPV",
        shortLabel: "Ditolak",
        className:
          "border-red-200 bg-red-100 text-red-800 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-200",
      };
    case "pending_spv":
    default:
      return {
        label: "Menunggu SPV",
        shortLabel: "Menunggu",
        className:
          "border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-200",
      };
  }
}

export function statementEvidenceUrl(photoId: string): string {
  return `/api/product-statements/evidence/${photoId}`;
}

export function statementSignaturesUrl(
  statementId: string,
  version?: string | null,
): string {
  const base = `/api/product-statements/${statementId}/signatures`;
  if (!version) return base;
  return `${base}?v=${encodeURIComponent(version)}`;
}

export type DisposalMovementType =
  | "compliment_out"
  | "expired_out"
  | "damage_out"
  | "adjustment_out";

export const DISPOSAL_MOVEMENT_LABELS: Record<DisposalMovementType, string> = {
  compliment_out: "Compliment / Review",
  expired_out: "Kedaluwarsa (Expired)",
  damage_out: "Rusak / Hama / Cacat",
  adjustment_out: "Penyesuaian / Selisih",
};

export function mapStatementCategoryToDisposalType(
  categoryName: string | null | undefined,
): DisposalMovementType {
  const lower = (categoryName ?? "").trim().toLowerCase();
  if (/(compliment|review)/.test(lower)) return "compliment_out";
  if (/(expired|kedaluwarsa)/.test(lower)) return "expired_out";
  if (/(rusak|hama|cacat)/.test(lower)) return "damage_out";
  return "adjustment_out";
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
