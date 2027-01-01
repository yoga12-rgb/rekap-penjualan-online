import { describe, expect, it } from "vitest";
import {
  DEFAULT_KITCHEN_ORDER_CONFIG,
  computeKitchenOrderSummary,
  formatKitchenOrderWhatsApp,
  getKitchenStepForSku,
  mergeKitchenOrderConfig,
  roundPlanQuantitiesForKitchen,
  roundQuantityForKitchen,
} from "./kitchenOrder";

describe("kitchenOrder", () => {
  it("merges partial or invalid config safely with defaults", () => {
    expect(mergeKitchenOrderConfig(null)).toEqual(DEFAULT_KITCHEN_ORDER_CONFIG);
    const merged = mergeKitchenOrderConfig({
      soBottomGrams: 120,
      soTopGrams: -5,
      boxesPerLoyang: 0,
      boluBoxesPerLoyang: 10,
      morningSharePct: 99,
      noteText: "  Catatan dapur  ",
    });
    expect(merged.soBottomGrams).toBe(120);
    expect(merged.soTopGrams).toBe(DEFAULT_KITCHEN_ORDER_CONFIG.soTopGrams);
    expect(merged.boxesPerLoyang).toBe(
      DEFAULT_KITCHEN_ORDER_CONFIG.boxesPerLoyang,
    );
    expect(merged.boluBoxesPerLoyang).toBe(10);
    expect(merged.morningSharePct).toBe(
      DEFAULT_KITCHEN_ORDER_CONFIG.morningSharePct,
    );
    expect(merged.noteText).toBe("Catatan dapur");
  });

  it("rounds abon reguler/mini, balances Bolu Susu 2-loyang recipes and Durian Sobek 5-box/10-mini recipes", () => {
    expect(roundQuantityForKitchen("SO", 5, 4)).toBe(8);
    expect(roundQuantityForKitchen("SOM", 9, 4)).toBe(16);
    expect(roundQuantityForKitchen("OTHER", 3.2, 4)).toBe(4);
    expect(getKitchenStepForSku("SO")).toBe(4);
    expect(getKitchenStepForSku("BK")).toBe(8);
    expect(getKitchenStepForSku("DS")).toBe(5);
    expect(getKitchenStepForSku("DSM")).toBe(10);

    const rounded = roundPlanQuantitiesForKitchen(
      [
        { id: "so", sku: "SO", rawQty: 5 },
        { id: "som", sku: "SOM", rawQty: 9 },
        { id: "bk", sku: "BK", rawQty: 6 }, // 1 loyang (8 box)
        { id: "bc", sku: "BC", rawQty: 0 },
        { id: "bd", sku: "BD", rawQty: 0 },
        { id: "ds", sku: "DS", rawQty: 3 }, // 6 mini -> deficit 4 mini (2 DS) -> 5 DS
        { id: "dsm", sku: "DSM", rawQty: 0 },
      ],
      DEFAULT_KITCHEN_ORDER_CONFIG,
    );

    expect(rounded.get("so")).toBe(8);
    expect(rounded.get("som")).toBe(16);
    // Bolu Susu balanced to 1 recipe (2 loyang = 16 box)
    expect(rounded.get("bk")).toBe(16);
    expect(rounded.get("ds")).toBe(5);
    expect(rounded.get("dsm")).toBe(0);

    // Mixed DS + DSM (1 DS + 3 DSM = 5 mini, deficit 5 mini -> +1 DSM +2 DS or +4 DSM -> total 10 mini)
    const mixedDurian = roundPlanQuantitiesForKitchen(
      [
        { id: "ds", sku: "DS", rawQty: 1 },
        { id: "dsm", sku: "DSM", rawQty: 3 },
      ],
      DEFAULT_KITCHEN_ORDER_CONFIG,
    );
    const totalMini = (mixedDurian.get("ds") ?? 0) * 2 + (mixedDurian.get("dsm") ?? 0);
    expect(totalMini % 10).toBe(0);
    expect(totalMini).toBe(10);
  });

  it("computes gramasi abon, loyang count, recipe balance, and WhatsApp message", () => {
    const summary = computeKitchenOrderSummary(
      [
        { sku: "SO", qty: 4 },
        { sku: "SOM", qty: 4 }, // +2 eq -> 6 eq
        { sku: "SP", qty: 4 },
        { sku: "AO", qty: 2 },
        { sku: "AP", qty: 2 },
        { sku: "BK", qty: 8 },
        { sku: "BC", qty: 8 },
        { sku: "DS", qty: 5 },
      ],
      DEFAULT_KITCHEN_ORDER_CONFIG,
    );

    expect(summary.soEq).toBe(6);
    expect(summary.soBottomTotalGrams).toBe(600);
    expect(summary.soTopTotalGrams).toBe(300);
    expect(summary.spBottomTotalGrams).toBe(400);
    expect(summary.aoTotalGrams).toBe(350);
    expect(summary.apTotalGrams).toBe(350);
    expect(summary.totalLoyang).toBe(3.5);
    expect(summary.boluIsRecipeBalanced).toBe(true);
    expect(summary.boluTotalRecipes).toBe(1);
    expect(summary.durianIsRecipeBalanced).toBe(true);
    expect(summary.durianTotalRecipes).toBe(1);

    const wa = formatKitchenOrderWhatsApp({
      orderTitle: "Orderan ke-1",
      items: [
        { sku: "SO", name: "Sapi Ori", categoryName: "Abon Gulung", qty: 4 },
        { sku: "SOM", name: "Sapi Ori Mini", categoryName: "Abon Gulung Mini", qty: 4 },
        { sku: "BK", name: "Bolu Susu Keju", categoryName: "Bolu Susu", qty: 8 },
        { sku: "BC", name: "Bolu Susu Coklat", categoryName: "Bolu Susu", qty: 8 },
        { sku: "DS", name: "Roti Durian Sobek", categoryName: "Roti Durian Sobek", qty: 5 },
      ],
    });
    expect(wa).toContain("Orderan ke-1");
    expect(wa).toContain("SO:4");
    expect(wa).toContain("SOM:4");
    expect(wa).toContain("SO B : 6x100=600 gram");
    expect(wa).toContain("*Note:* Siapkan abon sesuai perhitungan di atas, agar pemakaian abon tidak berlebihan.");
    expect(wa).toContain("Total 1,5 Loyang");
    expect(wa).toContain("Bolu Susu: 1 Resep (2 Loyang)");
    expect(wa).toContain("Durian Sobek: 1 Resep (5 eq)");
  });
});
