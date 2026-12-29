import { describe, expect, it } from "vitest";
import {
  calculateBundlingDiscount,
  filterBundlingCashiers,
  filterBundlingPackages,
  formatNumberInput,
  getBundlingDefaultRange,
  hasActiveBundlingFilter,
  normalizeBundlingManageSubTab,
  normalizeBundlingReportSubTab,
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

describe("normalizeBundlingManageSubTab & normalizeBundlingReportSubTab", () => {
  it("defaults manage sub-tab to cashiers and preserves valid values", () => {
    expect(normalizeBundlingManageSubTab(undefined)).toBe("cashiers");
    expect(normalizeBundlingManageSubTab(null)).toBe("cashiers");
    expect(normalizeBundlingManageSubTab("invalid")).toBe("cashiers");
    expect(normalizeBundlingManageSubTab("cashiers")).toBe("cashiers");
    expect(normalizeBundlingManageSubTab("packages")).toBe("packages");
  });

  it("defaults report sub-tab to cashiers and preserves valid values", () => {
    expect(normalizeBundlingReportSubTab(undefined)).toBe("cashiers");
    expect(normalizeBundlingReportSubTab(null)).toBe("cashiers");
    expect(normalizeBundlingReportSubTab("unknown")).toBe("cashiers");
    expect(normalizeBundlingReportSubTab("cashiers")).toBe("cashiers");
    expect(normalizeBundlingReportSubTab("outlets")).toBe("outlets");
    expect(normalizeBundlingReportSubTab("packages")).toBe("packages");
  });
});

describe("filterBundlingCashiers", () => {
  const sampleCashiers = [
    {
      id: "c1",
      outlet_id: "o1",
      name: "Rina Sari",
      profile_id: "p1",
      is_active: true,
      created_at: "2026-12-01T00:00:00Z",
      outlets: { name: "Dago" },
    },
    {
      id: "c2",
      outlet_id: "o1",
      name: "Bagus Pratama",
      profile_id: null,
      is_active: false,
      created_at: "2026-12-02T00:00:00Z",
      outlets: { name: "Dago" },
    },
    {
      id: "c3",
      outlet_id: "o2",
      name: "Dewi Lestari",
      profile_id: null,
      is_active: true,
      created_at: "2026-12-03T00:00:00Z",
      outlets: { name: "Sawangan" },
    },
  ];

  it("filters by outletId, active/inactive status, and case-insensitive query", () => {
    expect(
      filterBundlingCashiers(sampleCashiers, {
        outletId: "o1",
        status: "all",
        query: "",
      }).map((c) => c.id),
    ).toEqual(["c1", "c2"]);
    expect(
      filterBundlingCashiers(sampleCashiers, {
        outletId: "",
        status: "active",
        query: "rina",
      }).map((c) => c.id),
    ).toEqual(["c1"]);
    expect(
      filterBundlingCashiers(sampleCashiers, {
        outletId: "",
        status: "inactive",
        query: "dago",
      }).map((c) => c.id),
    ).toEqual(["c2"]);
    expect(
      filterBundlingCashiers(sampleCashiers, {
        outletId: "",
        status: "all",
        query: "SAWANGAN",
      }).map((c) => c.id),
    ).toEqual(["c3"]);
  });
});

describe("filterBundlingPackages", () => {
  const samplePackages = [
    {
      id: "p1",
      name: "Abon Gulung Isi 8",
      description: "Paket favorit pagi",
      discount_amount: 10000,
      is_active: true,
      sort_order: 1,
      created_at: "2026-12-01T00:00:00Z",
    },
    {
      id: "p2",
      name: "Roti Durian Sobek",
      description: "Promo akhir pekan",
      discount_amount: 15000,
      is_active: false,
      sort_order: 2,
      created_at: "2026-12-02T00:00:00Z",
    },
  ];

  it("filters by active/inactive status and case-insensitive query on name and description", () => {
    expect(
      filterBundlingPackages(samplePackages, {
        status: "all",
        query: "",
      }).map((p) => p.id),
    ).toEqual(["p1", "p2"]);
    expect(
      filterBundlingPackages(samplePackages, {
        status: "active",
        query: "pagi",
      }).map((p) => p.id),
    ).toEqual(["p1"]);
    expect(
      filterBundlingPackages(samplePackages, {
        status: "inactive",
        query: "DURIAN",
      }).map((p) => p.id),
    ).toEqual(["p2"]);
  });
});
