"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  ReceiptText,
  Landmark,
  ClipboardList,
  Clapperboard,
  Gift,
  FileSignature,
  Store,
  UtensilsCrossed,
  Package,
  Users,
  PanelLeftClose,
  PanelLeftOpen,
  Megaphone,
  Activity,
  Table,
  Building2,
  Boxes,
  PackagePlus,
  Tags,
  Factory,
  ArrowLeftRight,
  ClipboardCheck,
  FileBarChart,
  History,
  ShoppingBag,
  Loader2,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatBadgeCount,
  getActiveModule,
  getSidebarGroups,
  isRouteActive,
  type AppModule,
  type NavIconKey,
  type NavItemDef,
} from "@/lib/navMenu";
import {
  SIDEBAR_PARAM,
  hrefWithCurrentOrPersistentParams,
} from "@/lib/urlParams";
import { getRememberedHref, subscribeRouteMemory } from "@/lib/routeMemory";
import { triggerPointerPrefetch } from "@/lib/navProgress";
import { useInventoryTransferInboxCount } from "@/components/InventoryTransferInbox";

const SIDEBAR_STORAGE_KEY = "rajaklana_sidebar";

const ICON_MAP: Record<NavIconKey, LucideIcon> = {
  layoutDashboard: LayoutDashboard,
  receiptText: ReceiptText,
  landmark: Landmark,
  clipboardList: ClipboardList,
  clapperboard: Clapperboard,
  gift: Gift,
  fileSignature: FileSignature,
  megaphone: Megaphone,
  table: Table,
  package: Package,
  store: Store,
  utensilsCrossed: UtensilsCrossed,
  users: Users,
  activity: Activity,
  building2: Building2,
  boxes: Boxes,
  packagePlus: PackagePlus,
  tags: Tags,
  factory: Factory,
  arrowLeftRight: ArrowLeftRight,
  clipboardCheck: ClipboardCheck,
  fileBarChart: FileBarChart,
  history: History,
  shoppingBag: ShoppingBag,
};

export function Sidebar({
  isAdmin,
  isCentralKitchen = false,
  inventoryEnabled = true,
  pendingStatementsCount = 0,
}: {
  isAdmin: boolean;
  isCentralKitchen?: boolean;
  inventoryEnabled?: boolean;
  pendingStatementsCount?: number;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [memoryTick, setMemoryTick] = useState(0);

  useEffect(() => {
    setMounted(true);
    const unsubscribe = subscribeRouteMemory(() => {
      setMemoryTick((t) => t + 1);
    });
    try {
      const urlSidebar = new URLSearchParams(window.location.search).get(
        SIDEBAR_PARAM,
      );
      if (urlSidebar === "collapsed") {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, "collapsed");
        document.documentElement.dataset.sidebar = "collapsed";
        setCollapsed(true);
        return unsubscribe;
      }
      const storedCollapsed =
        document.documentElement.dataset.sidebar === "collapsed" ||
        localStorage.getItem(SIDEBAR_STORAGE_KEY) === "collapsed";
      if (storedCollapsed) {
        document.documentElement.dataset.sidebar = "collapsed";
      } else {
        delete document.documentElement.dataset.sidebar;
      }
      setCollapsed(storedCollapsed);
    } catch {
      // Abaikan jika storage tidak tersedia
    }
    return unsubscribe;
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(
          SIDEBAR_STORAGE_KEY,
          next ? "collapsed" : "expanded",
        );
        if (next) {
          document.documentElement.dataset.sidebar = "collapsed";
        } else {
          delete document.documentElement.dataset.sidebar;
        }
        const params = new URLSearchParams(window.location.search);
        if (params.has(SIDEBAR_PARAM)) {
          if (next) params.set(SIDEBAR_PARAM, "collapsed");
          else params.delete(SIDEBAR_PARAM);
          const search = params.toString();
          const nextUrl = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`;
          window.history.replaceState(window.history.state, "", nextUrl);
        }
      } catch {
        // Abaikan jika storage/history tidak tersedia
      }
      return next;
    });
  }

  const pendingTransfersCount = useInventoryTransferInboxCount();
  const activeModule: AppModule = isCentralKitchen
    ? "inventory"
    : inventoryEnabled
      ? getActiveModule(pathname)
      : "ops";
  const groups = getSidebarGroups(isAdmin, activeModule, isCentralKitchen);
  const pendingStatementsBadge = isAdmin
    ? formatBadgeCount(pendingStatementsCount)
    : null;
  const pendingTransfersBadge = formatBadgeCount(pendingTransfersCount);

  return (
    <aside
      className={cn(
        "app-sidebar hidden lg:flex sticky top-0 z-30 shrink-0 border-y border-r rounded-r-2xl flex-col h-screen",
        mounted && "transition-[width] duration-200",
      )}
      style={{
        borderColor: "var(--border)",
        backgroundColor: "var(--card)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <div
        className="app-sidebar-header p-4 border-b flex items-center justify-between gap-2"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="app-sidebar-label min-w-0">
          <div className="font-bold text-lg leading-tight truncate">
            Rajaklana Ops
          </div>
          <div className="text-xs" style={{ color: "var(--muted)" }}>
            Outlet Operations
          </div>
        </div>
        <button
          type="button"
          onClick={toggleCollapsed}
          className="inline-flex btn-ghost h-9 w-9 p-0 shrink-0 rounded-xl"
          aria-label={collapsed ? "Tampilkan sidebar" : "Sembunyikan sidebar"}
          title={collapsed ? "Tampilkan sidebar" : "Sembunyikan sidebar"}
        >
          {collapsed ? (
            <PanelLeftOpen size={18} />
          ) : (
            <PanelLeftClose size={18} />
          )}
        </button>
      </div>
      <nav
        aria-label="Navigasi Utama"
        className={cn(
          "p-2 text-sm flex-1 space-y-1",
          collapsed ? "overflow-visible" : "overflow-y-auto",
        )}
      >
        {!isCentralKitchen && inventoryEnabled && (
          <div className="mb-2">
            {collapsed ? (
              <Link
                href={activeModule === "ops" ? "/inventory" : "/dashboard"}
                prefetch={false}
                title={
                  activeModule === "ops"
                    ? "Pindah ke Stok & Produksi"
                    : "Pindah ke Omset & Ops"
                }
                aria-label={
                  activeModule === "ops"
                    ? "Pindah ke Stok & Produksi"
                    : "Pindah ke Omset & Ops"
                }
                className="flex h-10 w-full items-center justify-center rounded-xl bg-slate-100 text-slate-700 transition hover:bg-[var(--hover)] dark:bg-slate-800/80 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
              >
                {activeModule === "ops" ? (
                  <Boxes size={18} aria-hidden="true" />
                ) : (
                  <LayoutDashboard size={18} aria-hidden="true" />
                )}
              </Link>
            ) : (
              <div
                role="tablist"
                aria-label="Pilih mode modul"
                className="grid grid-cols-2 gap-1 rounded-xl p-1"
                style={{ backgroundColor: "var(--hover)" }}
              >
                <Link
                  href="/dashboard"
                  prefetch={false}
                  role="tab"
                  aria-selected={activeModule === "ops"}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                    activeModule === "ops"
                      ? "bg-brand text-white"
                      : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
                  )}
                >
                  <LayoutDashboard size={13} aria-hidden="true" />
                  <span>Omset &amp; Ops</span>
                </Link>
                <Link
                  href="/inventory"
                  prefetch={false}
                  role="tab"
                  aria-selected={activeModule === "inventory"}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                    activeModule === "inventory"
                      ? "bg-brand text-white"
                      : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
                  )}
                >
                  <Boxes size={13} aria-hidden="true" />
                  <span>Stok</span>
                </Link>
              </div>
            )}
          </div>
        )}
        {groups.map((group, groupIndex) => (
          <div key={group.id} className={cn(groupIndex > 0 && "pt-2.5")}>
            <div
              className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--muted)" }}
            >
              <span className="app-sidebar-label">{group.label}</span>
              <span className="app-sidebar-divider" aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavItem
                  key={item.href}
                  item={item}
                  collapsed={collapsed}
                  mounted={mounted}
                  memoryTick={memoryTick}
                  badge={
                    item.badgeKey === "pendingStatements"
                      ? pendingStatementsBadge
                      : item.badgeKey === "pendingTransfers"
                        ? pendingTransfersBadge
                        : null
                  }
                  pendingCount={
                    item.badgeKey === "pendingTransfers"
                      ? pendingTransfersCount
                      : pendingStatementsCount
                  }
                />
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div
        className="app-sidebar-label border-t p-3 text-[11px]"
        style={{ borderColor: "var(--border)", color: "var(--muted)" }}
      >
        Copyright {new Date().getFullYear()} Rajaklana
      </div>
    </aside>
  );
}

function NavItem({
  item,
  collapsed,
  mounted,
  memoryTick,
  badge,
  pendingCount,
}: {
  item: NavItemDef;
  collapsed: boolean;
  mounted: boolean;
  memoryTick: number;
  badge: string | null;
  pendingCount: number;
}) {
  void memoryTick;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const Icon = ICON_MAP[item.icon];
  const active = isRouteActive(pathname, item.href);
  const baseHref = hrefWithCurrentOrPersistentParams(
    item.href,
    pathname,
    searchParams,
  );
  const linkHref =
    mounted && !active ? getRememberedHref(item.href, baseHref) : baseHref;

  return (
    <Link
      href={linkHref}
      prefetch={false}
      onPointerDown={(e) => {
        triggerPointerPrefetch(router, linkHref, {
          pointerType: e.pointerType,
          button: e.button,
        });
      }}
      aria-label={collapsed ? item.label : undefined}
      aria-current={active ? "page" : undefined}
      className="group relative block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
    >
      <SidebarNavLinkContent
        Icon={Icon}
        label={item.label}
        active={active}
        badge={badge}
        pendingCount={pendingCount}
      />
      {collapsed && (
        <span
          role="tooltip"
          className="pointer-events-none invisible absolute left-full top-1/2 z-50 ml-2.5 -translate-y-1/2 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-xs font-medium opacity-0 shadow-lg transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100"
          style={{
            backgroundColor: "var(--card)",
            borderColor: "var(--border)",
            color: "var(--fg)",
            boxShadow: "var(--shadow-popover)",
          }}
        >
          {item.label}
          {badge ? ` (${badge})` : ""}
        </span>
      )}
    </Link>
  );
}

function SidebarNavLinkContent({
  Icon,
  label,
  active,
  badge,
  pendingCount,
}: {
  Icon: LucideIcon;
  label: string;
  active: boolean;
  badge: string | null;
  pendingCount: number;
}) {
  const { pending } = useLinkStatus();
  const showPending = pending && !active;
  const highlighted = active || showPending;

  return (
    <span
      aria-busy={showPending || undefined}
      className={cn(
        "app-sidebar-item flex items-center gap-2.5 rounded-xl px-3 py-2 transition",
        active
          ? "bg-red-50 text-red-700 font-medium dark:bg-red-900/30 dark:text-red-300"
          : showPending
            ? "bg-red-50/80 text-red-700 font-medium dark:bg-red-900/20 dark:text-red-300"
            : "hover:bg-[var(--hover)]",
      )}
      style={!highlighted ? { color: "var(--fg)" } : undefined}
    >
      <span className="relative inline-flex shrink-0">
        {showPending ? (
          <Loader2
            size={18}
            className="text-red-600 dark:text-red-300 motion-safe:animate-spin"
            aria-hidden="true"
          />
        ) : (
          <Icon
            size={18}
            className={active ? "text-red-600 dark:text-red-300" : ""}
            style={!active ? { color: "var(--muted)" } : undefined}
            aria-hidden="true"
          />
        )}
        {badge && (
          <span
            aria-hidden="true"
            className="app-sidebar-badge-dot absolute -right-2 -top-1.5 min-w-[16px] h-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white ring-2 ring-[var(--card)]"
          >
            {badge}
          </span>
        )}
      </span>
      <span className="app-sidebar-label flex-1 truncate">{label}</span>
      {badge && (
        <span
          aria-label={`${pendingCount} menunggu tindakan`}
          className="app-sidebar-badge-pill ml-auto inline-flex min-w-[20px] h-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-none text-white"
        >
          {badge}
        </span>
      )}
    </span>
  );
}
