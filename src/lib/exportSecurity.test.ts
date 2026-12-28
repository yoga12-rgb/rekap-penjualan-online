import { describe, expect, it } from "vitest";
import {
  MAX_EXCEL_CELL_LENGTH,
  MAX_EXPORT_HEADERS,
  MAX_EXPORT_ROWS,
  MAX_TRANSACTIONS_EXPORT_ROWS,
  sanitizeDownloadFilename,
  sanitizeExcelCell,
} from "./exportSecurity";

describe("exportSecurity", () => {
  it("exports expected safety bounds", () => {
    expect(MAX_EXPORT_HEADERS).toBe(50);
    expect(MAX_EXPORT_ROWS).toBe(10_000);
    expect(MAX_EXCEL_CELL_LENGTH).toBe(2_000);
    expect(MAX_TRANSACTIONS_EXPORT_ROWS).toBe(50_000);
  });

  describe("sanitizeDownloadFilename", () => {
    it("strips CRLF, quotes, path traversal, and unsafe chars", () => {
      expect(
        sanitizeDownloadFilename('bad"\r\nX-Injected: 1.xlsx', "dashboard_export"),
      ).toBe("bad_X-Injected_1.xlsx");
      expect(
        sanitizeDownloadFilename("../../evil/report.csv", "dashboard_export"),
      ).toBe("evil_report.xlsx");
      expect(
        sanitizeDownloadFilename("my_report_2026.csv.xlsx", "dashboard_export"),
      ).toBe("my_report_2026.xlsx");
    });

    it("falls back when empty or only punctuation", () => {
      expect(sanitizeDownloadFilename("", "dashboard_export")).toBe(
        "dashboard_export.xlsx",
      );
      expect(sanitizeDownloadFilename("   ", "dashboard_export")).toBe(
        "dashboard_export.xlsx",
      );
      expect(sanitizeDownloadFilename("...___...", "dashboard_export")).toBe(
        "dashboard_export.xlsx",
      );
      expect(sanitizeDownloadFilename(null, "dashboard_export")).toBe(
        "dashboard_export.xlsx",
      );
    });

    it("caps stem length at 80 chars and respects custom extension", () => {
      const longName = "a".repeat(120);
      const result = sanitizeDownloadFilename(longName, "fallback", ".xlsx");
      expect(result).toBe(`${"a".repeat(80)}.xlsx`);
    });
  });

  describe("sanitizeExcelCell", () => {
    it("neutralizes strings starting with formula trigger characters", () => {
      expect(sanitizeExcelCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
      expect(sanitizeExcelCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
      expect(sanitizeExcelCell("-1+1")).toBe("'-1+1");
      expect(sanitizeExcelCell("@SUM(1+1)")).toBe("'@SUM(1+1)");
      expect(sanitizeExcelCell("\t=1+1")).toBe("'\t=1+1");
      expect(sanitizeExcelCell("\r=1+1")).toBe("'\r=1+1");
    });

    it("preserves safe strings and finite numeric values including negative numbers", () => {
      expect(sanitizeExcelCell("Abon Original")).toBe("Abon Original");
      expect(sanitizeExcelCell(-5000)).toBe(-5000);
      expect(sanitizeExcelCell(0)).toBe(0);
      expect(sanitizeExcelCell(12500.5)).toBe(12500.5);
    });

    it("converts nullish, non-finite numbers, booleans, and truncates long strings", () => {
      expect(sanitizeExcelCell(null)).toBe("");
      expect(sanitizeExcelCell(undefined)).toBe("");
      expect(sanitizeExcelCell(Number.NaN)).toBe(0);
      expect(sanitizeExcelCell(Number.POSITIVE_INFINITY)).toBe(0);
      expect(sanitizeExcelCell(true)).toBe("Ya");
      expect(sanitizeExcelCell(false)).toBe("Tidak");

      const longSafe = "x".repeat(MAX_EXCEL_CELL_LENGTH + 50);
      expect(sanitizeExcelCell(longSafe)).toBe("x".repeat(MAX_EXCEL_CELL_LENGTH));

      const longFormula = `=${"y".repeat(MAX_EXCEL_CELL_LENGTH + 10)}`;
      expect(sanitizeExcelCell(longFormula)).toBe(
        `'=${"y".repeat(MAX_EXCEL_CELL_LENGTH - 2)}`,
      );
    });
  });
});
