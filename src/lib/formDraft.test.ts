import { describe, expect, it } from "vitest";
import {
  DEFAULT_DRAFT_MAX_AGE_MS,
  clearDraft,
  isInitialStockDraftMeaningful,
  isOpnameDraftMeaningful,
  isOrderDraftMeaningful,
  isProductionDraftMeaningful,
  isStatementDraftMeaningful,
  loadDraft,
  saveDraft,
} from "./formDraft";

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("formDraft", () => {
  it("saves, loads, and clears a draft envelope", () => {
    const storage = createMemoryStorage();
    const ok = saveDraft("draft_test", 1, { name: "Budi", qty: 2 }, storage);
    expect(ok).toBe(true);

    const loaded = loadDraft<{ name: string; qty: number }>(
      "draft_test",
      1,
      DEFAULT_DRAFT_MAX_AGE_MS,
      storage,
    );
    expect(loaded).not.toBeNull();
    expect(loaded?.data).toEqual({ name: "Budi", qty: 2 });
    expect(typeof loaded?.savedAt).toBe("number");

    clearDraft("draft_test", storage);
    expect(loadDraft("draft_test", 1, DEFAULT_DRAFT_MAX_AGE_MS, storage)).toBeNull();
  });

  it("removes draft on version mismatch", () => {
    const storage = createMemoryStorage();
    saveDraft("draft_v", 1, { text: "old" }, storage);

    expect(loadDraft("draft_v", 2, DEFAULT_DRAFT_MAX_AGE_MS, storage)).toBeNull();
    expect(storage.getItem("draft_v")).toBeNull();
  });

  it("removes draft when expired", () => {
    const storage = createMemoryStorage({
      draft_exp: JSON.stringify({
        version: 1,
        savedAt: Date.now() - DEFAULT_DRAFT_MAX_AGE_MS - 1000,
        data: { text: "stale" },
      }),
    });

    expect(loadDraft("draft_exp", 1, DEFAULT_DRAFT_MAX_AGE_MS, storage)).toBeNull();
    expect(storage.getItem("draft_exp")).toBeNull();
  });

  it("removes draft when JSON is corrupt", () => {
    const storage = createMemoryStorage({ draft_bad: "{not valid json" });

    expect(loadDraft("draft_bad", 1, DEFAULT_DRAFT_MAX_AGE_MS, storage)).toBeNull();
    expect(storage.getItem("draft_bad")).toBeNull();
  });

  it("returns false safely when storage throws quota error", () => {
    const quotaStorage: Storage = {
      ...createMemoryStorage(),
      setItem() {
        throw new Error("QuotaExceededError");
      },
    };
    expect(saveDraft("draft_full", 1, { big: "data" }, quotaStorage)).toBe(false);
  });

  it("detects meaningful statement drafts accurately", () => {
    expect(
      isStatementDraftMeaningful({
        cashierName: "   ",
        description: "",
        googleReviewUrl: "",
        items: [{ product_name: "", qty: 1 }],
      }),
    ).toBe(false);

    expect(
      isStatementDraftMeaningful({
        cashierName: "Arkan",
        description: "",
        googleReviewUrl: "",
        items: [{ product_name: "", qty: 1 }],
      }),
    ).toBe(true);

    expect(
      isStatementDraftMeaningful({
        cashierName: "",
        description: "",
        googleReviewUrl: "https://maps.app.goo.gl/abc",
        items: [{ product_name: "", qty: 1 }],
      }),
    ).toBe(true);

    expect(
      isStatementDraftMeaningful({
        cashierName: "",
        description: "",
        googleReviewUrl: "",
        items: [{ product_name: "Abon Pedas", qty: 1 }],
      }),
    ).toBe(true);

    expect(
      isStatementDraftMeaningful({
        cashierName: "",
        description: "",
        googleReviewUrl: "",
        items: [{ product_name: "", qty: 2 }],
      }),
    ).toBe(true);
  });

  it("detects meaningful order drafts accurately", () => {
    expect(
      isOrderDraftMeaningful({
        orderNumber: "  ",
        merchantId: "",
        netIncome: "",
        companyExpense: "",
        items: [{ product_variant_id: "", qty: 1, initial_price: "" }],
      }),
    ).toBe(false);

    expect(
      isOrderDraftMeaningful({
        orderNumber: "GF-123",
        merchantId: "",
        netIncome: "",
        companyExpense: "",
        items: [{ product_variant_id: "", qty: 1, initial_price: "" }],
      }),
    ).toBe(true);

    expect(
      isOrderDraftMeaningful({
        orderNumber: "",
        merchantId: "m-1",
        netIncome: "",
        companyExpense: "",
        items: [{ product_variant_id: "", qty: 1, initial_price: "" }],
      }),
    ).toBe(true);

    expect(
      isOrderDraftMeaningful({
        orderNumber: "",
        merchantId: "",
        netIncome: "",
        companyExpense: "",
        items: [{ product_variant_id: "v-1", qty: 1, initial_price: "" }],
      }),
    ).toBe(true);

    expect(
      isOrderDraftMeaningful({
        orderNumber: "",
        merchantId: "",
        netIncome: "",
        companyExpense: "",
        items: [{ product_variant_id: "", qty: 3, initial_price: "" }],
      }),
    ).toBe(true);
  });

  it("detects meaningful inventory opname, production, and initial stock drafts", () => {
    expect(
      isOpnameDraftMeaningful({ headerNotes: "", physicalInputs: {}, noteInputs: {} }),
    ).toBe(false);
    expect(
      isOpnameDraftMeaningful({ headerNotes: "", physicalInputs: { p1: "5" } }),
    ).toBe(true);

    expect(
      isProductionDraftMeaningful({ items: [{ productId: "", quantity: "" }] }),
    ).toBe(false);
    expect(
      isProductionDraftMeaningful({ items: [{ productId: "p1", quantity: "4" }] }),
    ).toBe(true);

    expect(
      isInitialStockDraftMeaningful({
        rows: [{ product_id: "", quantity: "", notes: " " }],
      }),
    ).toBe(false);
    expect(
      isInitialStockDraftMeaningful({
        rows: [{ product_id: "", quantity: "10", notes: "" }],
      }),
    ).toBe(true);
  });
});
