import { describe, expect, it } from "vitest";
import {
  formatBadgeCount,
  getActiveModule,
  getMobileNavConfig,
  getSidebarGroups,
  isMobilePopupActive,
  isRouteActive,
} from "./navMenu";

describe("navMenu", () => {
  it("formats badge counts safely", () => {
    expect(formatBadgeCount(0)).toBeNull();
    expect(formatBadgeCount(-1)).toBeNull();
    expect(formatBadgeCount(1)).toBe("1");
    expect(formatBadgeCount(99)).toBe("99");
    expect(formatBadgeCount(100)).toBe("99+");
    expect(formatBadgeCount(250)).toBe("99+");
  });

  it("matches exact and nested routes cleanly", () => {
    expect(isRouteActive("/dashboard", "/dashboard")).toBe(true);
    expect(isRouteActive("/masters/products/123", "/masters/products")).toBe(true);
    expect(isRouteActive("/masters/products-v2", "/masters/products")).toBe(false);
    expect(isRouteActive("/transactions", "/dashboard")).toBe(false);
  });

  it("has no duplicate labels across mobile tabs and popup items", () => {
    for (const isAdmin of [true, false]) {
      const cfg = getMobileNavConfig(isAdmin);
      const labels = [
        ...cfg.leftTabs.map((t) => t.label),
        ...cfg.rightTabs.map((t) => t.label),
        ...cfg.popupSections.flatMap((s) => s.items.map((i) => i.label)),
      ];
      expect(new Set(labels).size).toBe(labels.length);
    }
  });

  it("exposes all admin routes to admin and excludes admin-only routes from kasir", () => {
    const adminMobile = getMobileNavConfig(true);
    const adminHrefs = new Set([
      ...adminMobile.leftTabs.map((t) => t.href),
      ...adminMobile.rightTabs.map((t) => t.href),
      ...adminMobile.popupSections.flatMap((s) => s.items.map((i) => i.href)),
    ]);
    expect(adminHrefs.has("/reports/matrix")).toBe(true);
    expect(adminHrefs.has("/masters/outlets")).toBe(true);
    expect(adminHrefs.has("/masters/merchants")).toBe(true);
    expect(adminHrefs.has("/masters/products")).toBe(true);
    expect(adminHrefs.has("/masters/surveys")).toBe(true);
    expect(adminHrefs.has("/masters/users")).toBe(true);
    expect(adminHrefs.has("/masters/user-presence")).toBe(true);
    expect(adminHrefs.has("/statements")).toBe(true);
    expect(adminHrefs.has("/transfers")).toBe(true);
    expect(adminHrefs.has("/outlet-admin")).toBe(true);

    const kasirMobile = getMobileNavConfig(false);
    const kasirHrefs = [
      ...kasirMobile.leftTabs.map((t) => t.href),
      ...kasirMobile.rightTabs.map((t) => t.href),
      ...kasirMobile.popupSections.flatMap((s) => s.items.map((i) => i.href)),
    ];
    expect(kasirHrefs.some((h) => h.startsWith("/masters"))).toBe(false);
    expect(kasirHrefs.includes("/reports/matrix")).toBe(false);
    expect(kasirHrefs.includes("/statements")).toBe(true);
    expect(kasirHrefs.includes("/bundling")).toBe(true);
    expect(kasirHrefs.includes("/tiktok")).toBe(true);
    expect(kasirHrefs.includes("/ad-costs")).toBe(true);
    expect(kasirHrefs.includes("/transfers")).toBe(true);
    expect(kasirHrefs.includes("/outlet-admin")).toBe(true);

    const kasirSidebar = getSidebarGroups(false).flatMap((g) => g.items.map((i) => i.href));
    expect(kasirSidebar.some((h) => h.startsWith("/masters"))).toBe(false);
    expect(kasirSidebar.includes("/reports/matrix")).toBe(false);
    expect(kasirSidebar.includes("/transfers")).toBe(true);
    expect(kasirSidebar.includes("/outlet-admin")).toBe(true);

    const adminSidebar = getSidebarGroups(true).flatMap((g) => g.items.map((i) => i.href));
    expect(adminSidebar.includes("/reports/matrix")).toBe(true);
    expect(adminSidebar.includes("/transfers")).toBe(true);
    expect(adminSidebar.includes("/masters/surveys")).toBe(true);
    expect(adminSidebar.includes("/outlet-admin")).toBe(true);
  });

  it("computes isMobilePopupActive from popup sections", () => {
    expect(isMobilePopupActive("/masters/products/123", true)).toBe(true);
    expect(isMobilePopupActive("/statements", true)).toBe(true);
    expect(isMobilePopupActive("/dashboard", true)).toBe(false);
    expect(isMobilePopupActive("/surveys", true)).toBe(false);

    expect(isMobilePopupActive("/bundling", false)).toBe(true);
    expect(isMobilePopupActive("/statements", false)).toBe(false);
  });

  it("switches modules cleanly and locks central kitchen profiles to inventory mode", () => {
    expect(getActiveModule("/dashboard")).toBe("ops");
    expect(getActiveModule("/transfers")).toBe("ops");
    expect(getActiveModule("/inventory")).toBe("inventory");
    expect(getActiveModule("/inventory/initial-stock")).toBe("inventory");
    expect(isRouteActive("/inventory", "/inventory")).toBe(true);
    expect(isRouteActive("/inventory/initial-stock", "/inventory")).toBe(false);

    const adminInvSidebar = getSidebarGroups(true, "inventory").flatMap((g) =>
      g.items.map((i) => i.href),
    );
    expect(adminInvSidebar).toEqual([
      "/inventory",
      "/inventory/stock",
      "/inventory/production",
      "/inventory/sales",
      "/inventory/transfers",
      "/inventory/opname",
      "/inventory/initial-stock",
      "/inventory/eod",
      "/inventory/matrix",
      "/inventory/activity",
      "/inventory/master/categories",
      "/inventory/master/products",
    ]);

    const kasirInvSidebar = getSidebarGroups(false, "inventory", false);
    expect(kasirInvSidebar.flatMap((g) => g.items.map((i) => i.href))).toEqual([
      "/inventory",
      "/inventory/stock",
      "/inventory/sales",
      "/inventory/transfers",
      "/inventory/opname",
      "/inventory/eod",
      "/inventory/matrix",
    ]);
    const transferNavItem = kasirInvSidebar
      .flatMap((g) => g.items)
      .find((i) => i.href === "/inventory/transfers");
    expect(transferNavItem?.badgeKey).toBe("pendingTransfers");

    const proSidebar = getSidebarGroups(false, "ops", true).flatMap((g) =>
      g.items.map((i) => i.href),
    );
    expect(proSidebar).toEqual([
      "/inventory",
      "/inventory/stock",
      "/inventory/production",
      "/inventory/transfers",
      "/inventory/opname",
      "/inventory/matrix",
    ]);

    const proMobile = getMobileNavConfig(false, "ops", true);
    expect(proMobile.leftTabs.map((t) => t.href)).toEqual([
      "/inventory",
      "/inventory/stock",
    ]);
    expect(proMobile.rightTabs.map((t) => t.href)).toEqual([
      "/inventory/transfers",
      "/inventory/opname",
    ]);

    for (const [isAdm, isPro] of [
      [true, false],
      [false, false],
      [false, true],
    ] as const) {
      const invMobile = getMobileNavConfig(isAdm, "inventory", isPro);
      const invLabels = [
        ...invMobile.leftTabs.map((t) => t.label),
        ...invMobile.rightTabs.map((t) => t.label),
        ...invMobile.popupSections.flatMap((s) => s.items.map((i) => i.label)),
      ];
      expect(new Set(invLabels).size).toBe(invLabels.length);
    }
  });
});
