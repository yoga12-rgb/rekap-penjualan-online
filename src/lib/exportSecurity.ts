export const MAX_EXPORT_HEADERS = 50;
export const MAX_EXPORT_ROWS = 10_000;
export const MAX_EXCEL_CELL_LENGTH = 2_000;
export const MAX_TRANSACTIONS_EXPORT_ROWS = 50_000;

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;

export function sanitizeDownloadFilename(
  raw: unknown,
  fallback: string,
  extension = ".xlsx",
): string {
  const safeFallback = `${fallback}${extension}`;
  if (typeof raw !== "string") return safeFallback;

  const trimmed = raw.trim().replace(/(\.(csv|xlsx))+$/i, "");
  if (!trimmed) return safeFallback;

  const cleaned = trimmed
    .replace(/\.{2,}/g, "_")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/_{2,}/g, "_")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 80)
    .replace(/[._-]+$/g, "");

  return cleaned ? `${cleaned}${extension}` : safeFallback;
}

export function sanitizeExcelCell(value: unknown): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";

  const str = String(value);
  const needsPrefix = FORMULA_TRIGGER_RE.test(str);
  if (needsPrefix) {
    return `'${str.slice(0, MAX_EXCEL_CELL_LENGTH - 1)}`;
  }
  return str.slice(0, MAX_EXCEL_CELL_LENGTH);
}
