export type AppModule = "ops" | "inventory";

export type NavIconKey =
  | "layoutDashboard"
  | "receiptText"
  | "landmark"
  | "clipboardList"
  | "clapperboard"
  | "gift"
  | "fileSignature"
  | "megaphone"
  | "table"
  | "package"
  | "store"
  | "utensilsCrossed"
  | "users"
  | "activity"
  | "building2"
  | "boxes"
  | "packagePlus"
  | "tags"
  | "factory"
  | "arrowLeftRight"
  | "clipboardCheck"
  | "fileBarChart"
  | "history"
  | "shoppingBag";

export type NavBadgeKey = "pendingStatements" | "pendingTransfers";

export type NavItemDef = {
  href: string;
  label: string;
  icon: NavIconKey;
  adminOnly?: boolean;
  centralKitchenAllowed?: boolean;
  retailOnly?: boolean;
  badgeKey?: NavBadgeKey;
};

export type NavGroupDef = {
  id: string;
  label: string;
  adminOnly?: boolean;
  items: NavItemDef[];
};

export type MobileNavConfig = {
  leftTabs: NavItemDef[];
  rightTabs: NavItemDef[];
  popupSections: NavGroupDef[];
};

const SIDEBAR_GROUPS: NavGroupDef[] = [
  {
    id: "analytics",
    label: "Analitik",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: "layoutDashboard" },
      { href: "/reports/matrix", label: "Matriks Omset", icon: "table", adminOnly: true },
    ],
  },
  {
    id: "operations",
    label: "Operasional",
    items: [
      { href: "/transactions", label: "Transaksi", icon: "receiptText" },
      { href: "/transfers", label: "Bukti Transfer", icon: "landmark" },
      { href: "/ad-costs", label: "Iklan & Campaign", icon: "megaphone" },
      { href: "/surveys", label: "Survey", icon: "clipboardList" },
      { href: "/tiktok", label: "Konten TikTok", icon: "clapperboard" },
      { href: "/bundling", label: "Promo Bundling", icon: "gift" },
      { href: "/outlet-admin", label: "Admin Outlet", icon: "building2" },
    ],
  },
  {
    id: "approval",
    label: "Persetujuan",
    items: [
      {
        href: "/statements",
        label: "Berita Acara",
        icon: "fileSignature",
        badgeKey: "pendingStatements",
      },
    ],
  },
  {
    id: "masters",
    label: "Master Data",
    adminOnly: true,
    items: [
      { href: "/masters/outlets", label: "Outlet", icon: "store" },
      { href: "/masters/merchants", label: "Food Merchant", icon: "utensilsCrossed" },
      { href: "/masters/products", label: "Produk & Varian", icon: "package" },
      { href: "/masters/surveys", label: "Master Survey", icon: "clipboardList" },
      { href: "/masters/users", label: "Akun Kasir", icon: "users" },
      { href: "/masters/user-presence", label: "User Online", icon: "activity" },
    ],
  },
];

const INVENTORY_SIDEBAR_GROUPS: NavGroupDef[] = [
  {
    id: "inventory-ops",
    label: "Operasional Stok",
    items: [
      { href: "/inventory", label: "Dashboard Stok", icon: "boxes" },
      { href: "/inventory/stock", label: "Daftar Stok", icon: "package" },
      {
        href: "/inventory/production",
        label: "Produksi",
        icon: "factory",
        adminOnly: true,
        centralKitchenAllowed: true,
      },
      {
        href: "/inventory/sales",
        label: "Penjualan Stok",
        icon: "shoppingBag",
        retailOnly: true,
      },
      {
        href: "/inventory/transfers",
        label: "Transfer Stok",
        icon: "arrowLeftRight",
        badgeKey: "pendingTransfers",
      },
      {
        href: "/inventory/opname",
        label: "Stock Opname",
        icon: "clipboardCheck",
      },
      {
        href: "/inventory/initial-stock",
        label: "Stok Awal",
        icon: "packagePlus",
        adminOnly: true,
      },
    ],
  },
  {
    id: "inventory-reports",
    label: "Laporan Stok",
    items: [
      {
        href: "/inventory/eod",
        label: "Laporan EOD / WA",
        icon: "fileBarChart",
        retailOnly: true,
      },
      {
        href: "/inventory/matrix",
        label: "Matriks Stok",
        icon: "table",
      },
      {
        href: "/inventory/activity",
        label: "Log Aktivitas",
        icon: "history",
        adminOnly: true,
      },
    ],
  },
  {
    id: "inventory-masters",
    label: "Master Stok",
    adminOnly: true,
    items: [
      {
        href: "/inventory/master/categories",
        label: "Kategori Stok",
        icon: "tags",
        adminOnly: true,
      },
      {
        href: "/inventory/master/products",
        label: "Produk Stok",
        icon: "package",
        adminOnly: true,
      },
    ],
  },
];

export function getActiveModule(pathname: string): AppModule {
  if (pathname === "/inventory" || pathname.startsWith("/inventory/")) {
    return "inventory";
  }
  return "ops";
}

export function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/inventory") return pathname === "/inventory";
  return pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
}

export function formatBadgeCount(count: number): string | null {
  if (count <= 0) return null;
  if (count > 99) return "99+";
  return String(count);
}

export function getSidebarGroups(
  isAdmin: boolean,
  activeModule: AppModule = "ops",
  isCentralKitchen = false,
): NavGroupDef[] {
  const effectiveModule: AppModule = isCentralKitchen
    ? "inventory"
    : activeModule;
  const source =
    effectiveModule === "inventory" ? INVENTORY_SIDEBAR_GROUPS : SIDEBAR_GROUPS;

  return source
    .filter((group) => !group.adminOnly || isAdmin)
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          (!item.adminOnly ||
            isAdmin ||
            (Boolean(item.centralKitchenAllowed) && isCentralKitchen)) &&
          (!item.retailOnly || !isCentralKitchen),
      ),
    }))
    .filter((group) => group.items.length > 0);
}

export function getMobileNavConfig(
  isAdmin: boolean,
  activeModule: AppModule = "ops",
  isCentralKitchen = false,
): MobileNavConfig {
  const effectiveModule: AppModule = isCentralKitchen
    ? "inventory"
    : activeModule;

  if (effectiveModule === "inventory") {
    if (isAdmin) {
      return {
        leftTabs: [
          { href: "/inventory", label: "Stok", icon: "boxes" },
          { href: "/inventory/stock", label: "Batch", icon: "package" },
        ],
        rightTabs: [
          { href: "/inventory/sales", label: "Jual", icon: "shoppingBag" },
          {
            href: "/inventory/transfers",
            label: "Transfer",
            icon: "arrowLeftRight",
            badgeKey: "pendingTransfers",
          },
        ],
        popupSections: [
          {
            id: "inventory-quick",
            label: "Operasional Stok",
            items: [
              { href: "/inventory", label: "Dashboard Stok", icon: "boxes" },
              { href: "/inventory/stock", label: "Daftar Stok", icon: "package" },
              {
                href: "/inventory/production",
                label: "Produksi",
                icon: "factory",
              },
              {
                href: "/inventory/sales",
                label: "Penjualan Stok",
                icon: "shoppingBag",
              },
              {
                href: "/inventory/transfers",
                label: "Transfer Stok",
                icon: "arrowLeftRight",
                badgeKey: "pendingTransfers",
              },
              {
                href: "/inventory/opname",
                label: "Stock Opname",
                icon: "clipboardCheck",
              },
              {
                href: "/inventory/initial-stock",
                label: "Stok Awal",
                icon: "packagePlus",
              },
            ],
          },
          {
            id: "inventory-reports",
            label: "Laporan Stok",
            items: [
              {
                href: "/inventory/eod",
                label: "Laporan EOD / WA",
                icon: "fileBarChart",
              },
              {
                href: "/inventory/matrix",
                label: "Matriks Stok",
                icon: "table",
              },
              {
                href: "/inventory/activity",
                label: "Log Aktivitas",
                icon: "history",
              },
            ],
          },
          {
            id: "inventory-masters",
            label: "Master Stok",
            items: [
              {
                href: "/inventory/master/categories",
                label: "Kategori Stok",
                icon: "tags",
              },
              {
                href: "/inventory/master/products",
                label: "Produk Stok",
                icon: "package",
              },
            ],
          },
        ],
      };
    }

    if (isCentralKitchen) {
      return {
        leftTabs: [
          { href: "/inventory", label: "Stok", icon: "boxes" },
          { href: "/inventory/stock", label: "Batch", icon: "package" },
        ],
        rightTabs: [
          {
            href: "/inventory/transfers",
            label: "Transfer",
            icon: "arrowLeftRight",
            badgeKey: "pendingTransfers",
          },
          {
            href: "/inventory/opname",
            label: "Opname",
            icon: "clipboardCheck",
          },
        ],
        popupSections: [
          {
            id: "inventory-quick",
            label: "Operasional Produksi",
            items: [
              { href: "/inventory", label: "Dashboard Stok", icon: "boxes" },
              { href: "/inventory/stock", label: "Daftar Stok", icon: "package" },
              {
                href: "/inventory/production",
                label: "Produksi",
                icon: "factory",
              },
              {
                href: "/inventory/transfers",
                label: "Transfer Stok",
                icon: "arrowLeftRight",
                badgeKey: "pendingTransfers",
              },
              {
                href: "/inventory/opname",
                label: "Stock Opname",
                icon: "clipboardCheck",
              },
              {
                href: "/inventory/matrix",
                label: "Matriks Stok",
                icon: "table",
              },
            ],
          },
        ],
      };
    }

    return {
      leftTabs: [
        { href: "/inventory", label: "Stok", icon: "boxes" },
        { href: "/inventory/stock", label: "Batch", icon: "package" },
      ],
      rightTabs: [
        { href: "/inventory/sales", label: "Jual", icon: "shoppingBag" },
        {
          href: "/inventory/transfers",
          label: "Transfer",
          icon: "arrowLeftRight",
          badgeKey: "pendingTransfers",
        },
      ],
      popupSections: [
        {
          id: "inventory-quick",
          label: "Operasional Stok",
          items: [
            { href: "/inventory", label: "Dashboard Stok", icon: "boxes" },
            { href: "/inventory/stock", label: "Daftar Stok", icon: "package" },
            {
              href: "/inventory/sales",
              label: "Penjualan Stok",
              icon: "shoppingBag",
            },
            {
              href: "/inventory/transfers",
              label: "Transfer Stok",
              icon: "arrowLeftRight",
              badgeKey: "pendingTransfers",
            },
            {
              href: "/inventory/opname",
              label: "Stock Opname",
              icon: "clipboardCheck",
            },
          ],
        },
        {
          id: "inventory-reports",
          label: "Laporan Stok",
          items: [
            {
              href: "/inventory/eod",
              label: "Laporan EOD / WA",
              icon: "fileBarChart",
            },
            {
              href: "/inventory/matrix",
              label: "Matriks Stok",
              icon: "table",
            },
          ],
        },
      ],
    };
  }

  const leftTabs: NavItemDef[] = [
    { href: "/dashboard", label: "Dashboard", icon: "layoutDashboard" },
    { href: "/transactions", label: "Transaksi", icon: "receiptText" },
  ];

  const rightTabs: NavItemDef[] = isAdmin
    ? [
        { href: "/reports/matrix", label: "Matriks", icon: "table" },
        { href: "/surveys", label: "Survey", icon: "clipboardList" },
      ]
    : [
        {
          href: "/statements",
          label: "Berita Acara",
          icon: "fileSignature",
          badgeKey: "pendingStatements",
        },
        { href: "/surveys", label: "Survey", icon: "clipboardList" },
      ];

  const popupSections: NavGroupDef[] = isAdmin
    ? [
        {
          id: "ops-approval",
          label: "Operasional & Persetujuan",
          items: [
            {
              href: "/statements",
              label: "Berita Acara",
              icon: "fileSignature",
              badgeKey: "pendingStatements",
            },
            { href: "/transfers", label: "Bukti Transfer", icon: "landmark" },
            { href: "/tiktok", label: "Konten TikTok", icon: "clapperboard" },
            { href: "/bundling", label: "Promo Bundling", icon: "gift" },
            { href: "/ad-costs", label: "Iklan & Campaign", icon: "megaphone" },
            { href: "/outlet-admin", label: "Admin Outlet", icon: "building2" },
          ],
        },
        {
          id: "masters",
          label: "Master Data",
          items: [
            { href: "/masters/products", label: "Produk & Varian", icon: "package" },
            { href: "/masters/outlets", label: "Outlet", icon: "store" },
            { href: "/masters/merchants", label: "Merchant Online", icon: "utensilsCrossed" },
            { href: "/masters/users", label: "Akun Kasir", icon: "users" },
            { href: "/masters/user-presence", label: "User Online", icon: "activity" },
            { href: "/masters/surveys", label: "Master Survey", icon: "clipboardList" },
          ],
        },
      ]
    : [
        {
          id: "ops-more",
          label: "Operasional Lainnya",
          items: [
            { href: "/transfers", label: "Bukti Transfer", icon: "landmark" },
            { href: "/bundling", label: "Promo Bundling", icon: "gift" },
            { href: "/tiktok", label: "Konten TikTok", icon: "clapperboard" },
            { href: "/ad-costs", label: "Iklan & Campaign", icon: "megaphone" },
            { href: "/outlet-admin", label: "Admin Outlet", icon: "building2" },
          ],
        },
      ];

  return { leftTabs, rightTabs, popupSections };
}

export function isMobilePopupActive(
  pathname: string,
  isAdmin: boolean,
  activeModule: AppModule = "ops",
  isCentralKitchen = false,
): boolean {
  const { popupSections } = getMobileNavConfig(
    isAdmin,
    activeModule,
    isCentralKitchen,
  );
  return popupSections.some((section) =>
    section.items.some((item) => isRouteActive(pathname, item.href)),
  );
}
