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
  | "building2";

export type NavBadgeKey = "pendingStatements";

export type NavItemDef = {
  href: string;
  label: string;
  icon: NavIconKey;
  adminOnly?: boolean;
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

export function isRouteActive(pathname: string, href: string): boolean {
  return pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
}

export function formatBadgeCount(count: number): string | null {
  if (count <= 0) return null;
  if (count > 99) return "99+";
  return String(count);
}

export function getSidebarGroups(isAdmin: boolean): NavGroupDef[] {
  return SIDEBAR_GROUPS.filter((group) => !group.adminOnly || isAdmin)
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.adminOnly || isAdmin),
    }))
    .filter((group) => group.items.length > 0);
}

export function getMobileNavConfig(isAdmin: boolean): MobileNavConfig {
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

export function isMobilePopupActive(pathname: string, isAdmin: boolean): boolean {
  const { popupSections } = getMobileNavConfig(isAdmin);
  return popupSections.some((section) =>
    section.items.some((item) => isRouteActive(pathname, item.href)),
  );
}
