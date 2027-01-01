import { describe, expect, it } from "vitest";
import {
  MAX_SIGNATURE_DATA_LENGTH,
  calculateItemsTotalHpp,
  calculateItemsTotalQty,
  defaultDivisionForOutlet,
  formatFileSize,
  formatLongDateID,
  mapStatementCategoryToDisposalType,
  formatStatementProductLine,
  hasActiveStatementFilter,
  normalizeStatementStatus,
  normalizeStatementReportSubTab,
  normalizeStatementTab,
  statusMeta,
  validateSignatureDataUrl,
  getStatementDefaultRange,
  statementSignaturesUrl,
  normalizeNameKey,
  resolveMatchedCashierId,
} from "./statementData";

describe("statementData helpers", () => {
  it("normalizes tabs respecting role", () => {
    expect(normalizeStatementTab(undefined, "kasir")).toBe("input");
    expect(normalizeStatementTab(undefined, "super_admin")).toBe("list");
    expect(normalizeStatementTab("manage", "kasir")).toBe("input");
    expect(normalizeStatementTab("manage", "super_admin")).toBe("manage");
    expect(normalizeStatementTab("report", "kasir")).toBe("report");
    expect(normalizeStatementTab("unknown", "super_admin")).toBe("list");
  });

  it("normalizes statuses safely", () => {
    expect(normalizeStatementStatus("pending_spv")).toBe("pending_spv");
    expect(normalizeStatementStatus("approved")).toBe("approved");
    expect(normalizeStatementStatus("rejected")).toBe("rejected");
    expect(normalizeStatementStatus("invalid")).toBe("");
    expect(normalizeStatementStatus(null)).toBe("");
  });

  it("formats long Indonesian date and product line matching physical letter", () => {
    expect(formatLongDateID("2026-12-22")).toBe("22 Desember 2026");
    expect(formatLongDateID("bad-date")).toBe("bad-date");
    expect(formatStatementProductLine("Ayam Pedas isi 8", 1)).toBe(
      "Ayam Pedas isi 8 (1)",
    );
    expect(formatStatementProductLine("  Bolu Susu  ", 3.9)).toBe("Bolu Susu (3)");
    expect(formatStatementProductLine("", 0)).toBe("- (1)");
  });

  it("builds default division name from outlet", () => {
    expect(defaultDivisionForOutlet("Pahlawan")).toBe("Kasir Pahlawan");
    expect(defaultDivisionForOutlet("Kasir Pusat")).toBe("Kasir Pusat");
    expect(defaultDivisionForOutlet("   ")).toBe("Kasir");
  });

  it("calculates total qty and HPP defensively", () => {
    expect(
      calculateItemsTotalQty([{ qty: 2 }, { qty: -5 }, { qty: 3.7 }]),
    ).toBe(5);
    expect(
      calculateItemsTotalHpp([
        { qty: 2, unit_hpp: 15000 },
        { qty: 1, unit_hpp: null },
        { qty: 3, unit_hpp: 5000 },
      ]),
    ).toBe(45000);
  });

  it("validates PNG signature data URLs", () => {
    expect(validateSignatureDataUrl("")).toEqual({
      valid: false,
      error: "Tanda tangan wajib diisi",
    });
    expect(validateSignatureDataUrl("data:image/jpeg;base64,abc")).toEqual({
      valid: false,
      error: "Format tanda tangan harus gambar PNG",
    });
    expect(validateSignatureDataUrl("data:image/png;base64,short")).toEqual({
      valid: false,
      error: "Tanda tangan terlalu singkat / kosong",
    });
    const validSample = `data:image/png;base64,${"A".repeat(200)}`;
    expect(validateSignatureDataUrl(validSample)).toEqual({
      valid: true,
      value: validSample,
    });
    const tooLarge = `data:image/png;base64,${"A".repeat(MAX_SIGNATURE_DATA_LENGTH)}`;
    expect(validateSignatureDataUrl(tooLarge).valid).toBe(false);
  });

  it("detects active statement filters and status metadata", () => {
    const def = getStatementDefaultRange();
    expect(
      hasActiveStatementFilter({
        tab: "list",
        from: def.from,
        to: def.to,
        outlet: "",
        category: "",
        status: "",
      }),
    ).toBe(false);
    expect(
      hasActiveStatementFilter({
        tab: "list",
        from: def.from,
        to: def.to,
        outlet: "",
        category: "",
        status: "pending_spv",
      }),
    ).toBe(true);
    expect(statusMeta("approved").label).toBe("Disetujui SPV");
    expect(statusMeta("rejected").shortLabel).toBe("Ditolak");
    expect(statusMeta("pending_spv").label).toBe("Menunggu SPV");
    expect(formatFileSize(1536)).toBe("1.5 KB");
  });

  it("builds lazy-load signature URL with optional version cache-buster", () => {
    expect(statementSignaturesUrl("abc-123")).toBe(
      "/api/product-statements/abc-123/signatures",
    );
    expect(statementSignaturesUrl("abc-123", null)).toBe(
      "/api/product-statements/abc-123/signatures",
    );
    expect(statementSignaturesUrl("abc-123", "")).toBe(
      "/api/product-statements/abc-123/signatures",
    );
    expect(statementSignaturesUrl("abc-123", "2026-12-24T10:00:00+00:00")).toBe(
      "/api/product-statements/abc-123/signatures?v=2026-12-24T10%3A00%3A00%2B00%3A00",
    );
  });

  it("normalizes staff names and resolves matching cashier_id scoped by outlet", () => {
    const suggestions = [
      { id: "c-jombang", outlet_id: "o-jombang", name: "BAEBY FAIRUZ HASIBUAN" },
      { id: "c-pamulang", outlet_id: "o-pamulang", name: "NURUL LUTFIAH" },
    ];

    expect(normalizeNameKey("  Baeby   Fairuz\tHasibuan ")).toBe(
      "baeby fairuz hasibuan",
    );
    expect(
      resolveMatchedCashierId("BAEBY FAIRUZ HASIBUAN", "o-jombang", suggestions),
    ).toBe("c-jombang");
    expect(
      resolveMatchedCashierId(
        "  baeby   fairuz hasibuan  ",
        "o-jombang",
        suggestions,
      ),
    ).toBe("c-jombang");
    expect(
      resolveMatchedCashierId("BAEBY FAIRUZ HASIBUAN", "o-pamulang", suggestions),
    ).toBeNull();
    expect(resolveMatchedCashierId("", "o-jombang", suggestions)).toBeNull();
    expect(
      resolveMatchedCashierId("Kasir Sementara", "o-jombang", suggestions),
    ).toBeNull();
  });

  it("normalizes statement report sub-tab safely defaulting to category", () => {
    expect(normalizeStatementReportSubTab(undefined)).toBe("category");
    expect(normalizeStatementReportSubTab(null)).toBe("category");
    expect(normalizeStatementReportSubTab("invalid")).toBe("category");
    expect(normalizeStatementReportSubTab("category")).toBe("category");
    expect(normalizeStatementReportSubTab("outlet")).toBe("outlet");
    expect(normalizeStatementReportSubTab("product")).toBe("product");
  });

  it("maps statement categories to inventory disposal movement types", () => {
    expect(mapStatementCategoryToDisposalType("Compliment / Google Review")).toBe("compliment_out");
    expect(mapStatementCategoryToDisposalType("Expired / Kedaluwarsa")).toBe("expired_out");
    expect(mapStatementCategoryToDisposalType("Rusak / Hama")).toBe("damage_out");
    expect(mapStatementCategoryToDisposalType("Cacat Produksi")).toBe("damage_out");
    expect(mapStatementCategoryToDisposalType("Hilang / Selisih Stok")).toBe("adjustment_out");
    expect(mapStatementCategoryToDisposalType(null)).toBe("adjustment_out");
  });
});
