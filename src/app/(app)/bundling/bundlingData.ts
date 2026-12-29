import { daysAgoWIBKey, todayWIBKey } from "@/lib/date";
import {
  getDatePresetRange,
  type StandardDatePresetKey,
} from "@/lib/filterPresets";

export type BundlingTab = "report" | "input" | "manage";
export type BundlingManageSubTab = "cashiers" | "packages";
export type BundlingReportSubTab = "cashiers" | "outlets" | "packages";
export type BundlingActiveStatusFilter = "all" | "active" | "inactive";
export type BundlingDatePreset = StandardDatePresetKey;

export type BundlingPackage = {
  id: string;
  name: string;
  description: string | null;
  discount_amount: number;
  is_active: boolean;
  sort_order: number;
  created_at: string;
};

export type BundlingCashier = {
  id: string;
  outlet_id: string;
  name: string;
  profile_id: string | null;
  is_active: boolean;
  created_at: string;
  outlets?: { name: string } | null;
};

export type BundlingSale = {
  id: string;
  outlet_id: string;
  cashier_id: string;
  package_id: string;
  qty: number;
  discount_per_package: number;
  total_discount: number;
  note: string | null;
  sold_at: string;
  sale_date: string;
  created_at: string;
  outlets?: { name: string } | null;
  bundling_cashiers?: { name: string } | null;
  bundling_packages?: { name: string; discount_amount: number } | null;
};

export type BundlingPackageBreakdown = {
  packageId: string;
  packageName: string;
  qty: number;
  totalDiscount: number;
};

export type BundlingCashierReportRow = {
  cashierId: string;
  cashierName: string;
  outletId: string;
  outletName: string;
  isActive: boolean;
  entriesCount: number;
  totalQty: number;
  totalDiscount: number;
  lastSoldAt: string | null;
  packageBreakdown: BundlingPackageBreakdown[];
};

export type BundlingOutletReportRow = {
  outletId: string;
  outletName: string;
  entriesCount: number;
  totalQty: number;
  totalDiscount: number;
  activeCashiersInPeriod: number;
  totalActiveCashiers: number;
  lastSoldAt: string | null;
  packageBreakdown: BundlingPackageBreakdown[];
};

export type BundlingPackageReportRow = {
  packageId: string;
  packageName: string;
  discountAmount: number;
  isActive: boolean;
  entriesCount: number;
  totalQty: number;
  totalDiscount: number;
};

export type BundlingReportSummary = {
  totalEntries: number;
  totalQty: number;
  totalDiscount: number;
  activeOutletsCount: number;
  activeCashiersCount: number;
};

export type BundlingReportData = {
  summary: BundlingReportSummary;
  byCashier: BundlingCashierReportRow[];
  byOutlet: BundlingOutletReportRow[];
  byPackage: BundlingPackageReportRow[];
};

export type BundlingFilter = {
  tab: BundlingTab;
  from: string;
  to: string;
  outlet: string;
  pkg: string;
  rangeWasReversed?: boolean;
};

export const EMPTY_BUNDLING_REPORT: BundlingReportData = {
  summary: {
    totalEntries: 0,
    totalQty: 0,
    totalDiscount: 0,
    activeOutletsCount: 0,
    activeCashiersCount: 0,
  },
  byCashier: [],
  byOutlet: [],
  byPackage: [],
};

export function normalizeBundlingTab(
  raw?: string | null,
  role: "super_admin" | "kasir" = "super_admin",
): BundlingTab {
  if (raw === "report" || raw === "input" || raw === "manage") {
    return raw;
  }
  return role === "kasir" ? "input" : "report";
}

export function normalizeBundlingManageSubTab(
  raw?: string | null,
): BundlingManageSubTab {
  if (raw === "cashiers" || raw === "packages") {
    return raw;
  }
  return "cashiers";
}

export function normalizeBundlingReportSubTab(
  raw?: string | null,
): BundlingReportSubTab {
  if (raw === "cashiers" || raw === "outlets" || raw === "packages") {
    return raw;
  }
  return "cashiers";
}

export function filterBundlingCashiers(
  cashiers: BundlingCashier[],
  {
    outletId,
    status,
    query,
  }: {
    outletId: string;
    status: BundlingActiveStatusFilter;
    query: string;
  },
): BundlingCashier[] {
  const q = query.trim().toLowerCase();
  return cashiers.filter((c) => {
    if (outletId && c.outlet_id !== outletId) return false;
    if (status === "active" && !c.is_active) return false;
    if (status === "inactive" && c.is_active) return false;
    if (!q) return true;
    const haystack = [c.name, c.outlets?.name ?? ""].join(" ").toLowerCase();
    return haystack.includes(q);
  });
}

export function filterBundlingPackages(
  packages: BundlingPackage[],
  {
    status,
    query,
  }: {
    status: BundlingActiveStatusFilter;
    query: string;
  },
): BundlingPackage[] {
  const q = query.trim().toLowerCase();
  return packages.filter((p) => {
    if (status === "active" && !p.is_active) return false;
    if (status === "inactive" && p.is_active) return false;
    if (!q) return true;
    const haystack = [p.name, p.description ?? ""].join(" ").toLowerCase();
    return haystack.includes(q);
  });
}

export function calculateBundlingDiscount(
  qty: number,
  discountPerPackage: number,
): number {
  const safeQty =
    Number.isFinite(qty) && qty > 0 ? Math.trunc(qty) : 0;
  const safeDiscount =
    Number.isFinite(discountPerPackage) && discountPerPackage >= 0
      ? discountPerPackage
      : 0;
  return safeQty * safeDiscount;
}

export function parseDiscountAmount(raw: string | number): number {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : 0;
  }
  const digits = raw.replace(/\D/g, "");
  return digits ? Number(digits) : 0;
}

export function formatNumberInput(value: string | number): string {
  const digits = String(value).replace(/\D/g, "");
  return digits ? Number(digits).toLocaleString("id-ID") : "";
}

export function getBundlingDefaultRange() {
  return {
    from: daysAgoWIBKey(29),
    to: todayWIBKey(),
  };
}

export function getBundlingPresetRange(preset: BundlingDatePreset) {
  return getDatePresetRange(preset);
}

export function hasActiveBundlingFilter(
  filter: Pick<BundlingFilter, "from" | "to" | "outlet" | "pkg">,
) {
  const def = getBundlingDefaultRange();
  return (
    filter.from !== def.from ||
    filter.to !== def.to ||
    Boolean(filter.outlet) ||
    Boolean(filter.pkg)
  );
}
