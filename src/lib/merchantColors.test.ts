import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  getMerchantTheme,
  resolvedHex,
} from "./merchantColors";

describe("merchantColors WCAG contrast", () => {
  it("computes accurate WCAG 2.1 contrast ratios", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 2);
    expect(contrastRatio("#0f172a", "#ffffff")).toBeGreaterThan(15);
  });

  it("ensures all preset and fallback themes pass WCAG AA in light and dark modes", () => {
    const names = [
      "GoFood",
      "GrabFood",
      "Shopee Food",
      "TikTok Go",
      "Tokopedia Food",
      "Merchant A",
      "Merchant B",
      "Merchant C",
      null,
      undefined,
    ];

    for (const name of names) {
      const theme = getMerchantTheme(name);
      expect(
        contrastRatio(theme.softFg, theme.soft),
        `light soft text contrast for ${String(name)}`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(theme.dot, theme.soft),
        `light dot contrast for ${String(name)}`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrastRatio(theme.darkSoftFg, theme.darkSoft),
        `dark soft text contrast for ${String(name)}`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(theme.darkDot, theme.darkSoft),
        `dark dot contrast for ${String(name)}`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrastRatio(theme.fg, theme.bg),
        `solid contrast for ${String(name)}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("ensures extreme custom hex colors (including Shopee orange/amber) pass WCAG AA", () => {
    const customColors = [
      "#f59e0b",
      "#fb923c",
      "#ee4d2d",
      "#facc15",
      "#ffffff",
      "#000000",
      "#e11d2a",
      "#00b14f",
      "#6366f1",
      "#111827",
    ];

    for (const hex of customColors) {
      const theme = getMerchantTheme("Shopee Food", hex);
      expect(
        contrastRatio(theme.softFg, theme.soft),
        `light soft text contrast for ${hex}`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(theme.dot, theme.soft),
        `light dot contrast for ${hex}`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrastRatio(theme.darkSoftFg, theme.darkSoft),
        `dark soft text contrast for ${hex}`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(theme.darkDot, theme.darkSoft),
        `dark dot contrast for ${hex}`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrastRatio(theme.fg, theme.bg),
        `solid contrast for ${hex}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("preserves resolvedHex behavior for custom, preset, and fallback merchants", () => {
    expect(resolvedHex("Shopee Food", "#FB923C")).toBe("#fb923c");
    expect(resolvedHex("Shopee Food", null)).toBe("#ee4d2d");
    expect(resolvedHex("GoFood")).toBe("#e11d2a");
    expect(resolvedHex("GrabFood")).toBe("#00b14f");
    expect(resolvedHex("Merchant Lain")).toMatch(/^#[0-9a-f]{6}$/);
  });
});
