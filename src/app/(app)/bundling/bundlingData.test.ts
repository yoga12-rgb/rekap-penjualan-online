import { describe, expect, it } from "vitest";
import {
  calculateBundlingDiscount,
  formatNumberInput,
  getBundlingDefaultRange,
  hasActiveBundlingFilter,
  normalizeBundlingTab,
  parseDiscountAmount,
} from "./bundlingData";

describe("normalizeBundlingTab", () => {
  it("defaults based on user role when absent or invalid", () => {
    expect(normalizeBundlingTab(undefined, "super_admin")).toBe("report");
    expect(normalizeBundlingTab(undefined, "kasir")).toBe("input");
    expect(normalizeBundlingTab("invalid", "kasir")).toBe("input");
    expect(normalizeBundlingTab("manage", "kasir")).toBe("manage");
  });
});

describe("calculateBundlingDiscount", () => {
  it("multiplies integer qty by non-negative discount per package", () => {
    expect(calculateBundlingDiscount(3, 10000)).toBe(30000);
    expect(calculateBundlingDiscount(2.9, 15000)).toBe(30000);
    expect(calculateBundlingDiscount(0, 10000)).toBe(0);
    expect(calculateBundlingDiscount(-2, 10000)).toBe(0);
    expect(calculateBundlingDiscount(2, -5000)).toBe(0);
    expect(calculateBundlingDiscount(Number.NaN, 5000)).toBe(0);
  });
});

describe("parseDiscountAmount & formatNumberInput", () => {
  it("parses formatted Indonesian currency strings and formats cleanly", () => {
    expect(parseDiscountAmount("15.000")).toBe(15000);
    expect(parseDiscountAmount("Rp 10.000")).toBe(10000);
    expect(parseDiscountAmount("")).toBe(0);
    expect(parseDiscountAmount(-100)).toBe(0);
    expect(formatNumberInput("15000")).toBe("15.000");
    expect(formatNumberInput("")).toBe("");
  });
});

describe("hasActiveBundlingFilter", () => {
  it("detects default vs modified date, outlet, and package filters", () => {
    const def = getBundlingDefaultRange();
    expect(
      hasActiveBundlingFilter({
        from: def.from,
        to: def.to,
        outlet: "",
        pkg: "",
      }),
    ).toBe(false);
    expect(
      hasActiveBundlingFilter({
        from: def.from,
        to: def.to,
        outlet: "out-1",
        pkg: "",
      }),
    ).toBe(true);
    expect(
      hasActiveBundlingFilter({
        from: def.from,
        to: def.to,
        outlet: "",
        pkg: "pkg-1",
      }),
    ).toBe(true);
  });
});
