"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  LayoutDashboard,
  ReceiptText,
  Landmark,
  ClipboardList,
  Clapperboard,
  Gift,
  FileSignature,
  Megaphone,
  Table,
  Package,
  Store,
  UtensilsCrossed,
  Users,
  Activity,
  LayoutGrid,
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
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useScrollLock } from "@/lib/useScrollLock";
import { isTopModal, popModal, pushModal } from "@/lib/modalStack";
import {
  formatBadgeCount,
  getActiveModule,
  getMobileNavConfig,
  isMobilePopupActive,
  isRouteActive,
  type AppModule,
  type NavIconKey,
  type NavItemDef,
} from "@/lib/navMenu";
import { hrefWithCurrentOrPersistentParams } from "@/lib/urlParams";
import { getRememberedHref, subscribeRouteMemory } from "@/lib/routeMemory";
import {
  shouldStartNavProgress,
  triggerPointerPrefetch,
} from "@/lib/navProgress";
import { useInventoryTransferInboxCount } from "@/components/InventoryTransferInbox";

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

export function MobileNavbar({
  isAdmin = false,
  isCentralKitchen = false,
  inventoryEnabled = true,
  pendingStatementsCount = 0,
}: {
  isAdmin?: boolean;
  isCentralKitchen?: boolean;
  inventoryEnabled?: boolean;
  pendingStatementsCount?: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const [isOpen, setIsOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [memoryTick, setMemoryTick] = useState(0);
  const [isPendingPopupNav, setIsPendingPopupNav] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pendingPopupTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setMounted(true);
    const unsubscribe = subscribeRouteMemory(() => {
      setMemoryTick((t) => t + 1);
    });
    return () => {
      unsubscribe();
      if (pendingPopupTimerRef.current !== null) {
        window.clearTimeout(pendingPopupTimerRef.current);
        pendingPopupTimerRef.current = null;
      }
    };
  }, []);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  const modalIdRef = useRef<symbol | null>(null);
  const dialogTitleId = useId();
  useScrollLock(isOpen);

  function openMenu() {
    setIsMounted(true);
    setIsOpen(true);
  }

  function closeMenu() {
    setIsOpen(false);
  }

  function toggleMenu() {
    if (isOpen) closeMenu();
    else openMenu();
  }

  function startPendingPopupNav() {
    if (pendingPopupTimerRef.current !== null) {
      window.clearTimeout(pendingPopupTimerRef.current);
      pendingPopupTimerRef.current = null;
    }
    setIsPendingPopupNav(true);
    pendingPopupTimerRef.current = window.setTimeout(() => {
      pendingPopupTimerRef.current = null;
      setIsPendingPopupNav(false);
    }, 8_000);
  }

  // Keep popup mounted during exit animation before unmounting
  useEffect(() => {
    if (isOpen || !isMounted) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      setIsMounted(false);
    }, prefersReduced ? 0 : 200);
    return () => window.clearTimeout(timer);
  }, [isOpen, isMounted]);

  // Close popup automatically whenever route/params change
  useEffect(() => {
    if (pendingPopupTimerRef.current !== null) {
      window.clearTimeout(pendingPopupTimerRef.current);
      pendingPopupTimerRef.current = null;
    }
    setIsPendingPopupNav(false);
    setIsOpen(false);
  }, [pathname, search]);

  // Manage modal stack, Escape key, and focus handoff when popup opens/closes
  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      if (modalIdRef.current === null) {
        modalIdRef.current = Symbol("mobile-nav-popup");
      }
      const modalId = modalIdRef.current;
      pushModal(modalId);
      const frameId = requestAnimationFrame(() => {
        if (isTopModal(modalId)) {
          closeButtonRef.current?.focus();
        }
      });

      function onKeyDown(e: KeyboardEvent) {
        if (e.key === "Escape" && isTopModal(modalId)) {
          e.preventDefault();
          setIsOpen(false);
        }
      }

      document.addEventListener("keydown", onKeyDown);
      return () => {
        cancelAnimationFrame(frameId);
        document.removeEventListener("keydown", onKeyDown);
        popModal(modalId);
      };
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      triggerRef.current?.focus();
    }
  }, [isOpen]);

  const admin = Boolean(isAdmin);
  const pendingTransfersCount = useInventoryTransferInboxCount();
  const activeModule: AppModule = isCentralKitchen
    ? "inventory"
    : inventoryEnabled
      ? getActiveModule(pathname)
      : "ops";
  const { leftTabs, rightTabs, indexedSections } = useMemo(() => {
    const config = getMobileNavConfig(admin, activeModule, isCentralKitchen);
    const sections = config.popupSections.reduce<
      Array<{
        id: string;
        label: string;
        items: Array<{ item: NavItemDef; globalIndex: number }>;
      }>
    >((acc, section) => {
      const startIndex = acc.reduce((sum, s) => sum + s.items.length, 0);
      return [
        ...acc,
        {
          id: section.id,
          label: section.label,
          items: section.items.map((item, idx) => ({
            item,
            globalIndex: startIndex + idx,
          })),
        },
      ];
    }, []);
    return {
      leftTabs: config.leftTabs,
      rightTabs: config.rightTabs,
      indexedSections: sections,
    };
  }, [admin, activeModule, isCentralKitchen]);
  const isSubMenuRouteActive = isMobilePopupActive(
    pathname,
    admin,
    activeModule,
    isCentralKitchen,
  );
  const pendingStatementsBadge =
    admin && activeModule === "ops"
      ? formatBadgeCount(pendingStatementsCount)
      : null;
  const pendingTransfersBadge = formatBadgeCount(pendingTransfersCount);
  const pendingBadge = pendingStatementsBadge;
  const activePendingCount = pendingStatementsCount;

  function renderTab(tab: NavItemDef) {
    void memoryTick;
    const Icon = ICON_MAP[tab.icon];
    const isActive = isRouteActive(pathname, tab.href);
    const badge =
      tab.badgeKey === "pendingTransfers"
        ? pendingTransfersBadge
        : tab.badgeKey === "pendingStatements"
          ? pendingStatementsBadge
          : null;
    const baseHref = hrefWithCurrentOrPersistentParams(
      tab.href,
      pathname,
      searchParams,
    );
    const linkHref =
      mounted && !isActive ? getRememberedHref(tab.href, baseHref) : baseHref;

    return (
      <Link
        key={tab.href}
        href={linkHref}
        prefetch={false}
        onPointerDown={(e) => {
          triggerPointerPrefetch(router, linkHref, {
            pointerType: e.pointerType,
            button: e.button,
          });
        }}
        aria-current={isActive ? "page" : undefined}
        className="flex-1 min-w-0 h-full rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
      >
        <MobileBottomTabContent
          Icon={Icon}
          label={tab.label}
          isActive={isActive}
          badge={badge}
        />
      </Link>
    );
  }

  return (
    <>
      {/* Backdrop overlay when sub-menu is open or animating out */}
      {isMounted && (
        <div
          className={cn(
            "fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] lg:hidden",
            isOpen
              ? "animate-macos-backdrop-in pointer-events-auto"
              : "animate-macos-backdrop-out pointer-events-none",
          )}
          onClick={closeMenu}
          aria-hidden="true"
        />
      )}

      <nav
        aria-label="Navigasi Mobile Bawah"
        className="lg:hidden fixed left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-[460px] z-50 pointer-events-none"
        style={{ bottom: "calc(0.875rem + env(safe-area-inset-bottom, 0px))" }}
      >
        {/* Quick Hub Popup (Floating Capsule Above) */}
        {isMounted && (
          <div
            className={cn(
              "absolute bottom-full mb-3 left-1/2 -translate-x-1/2 w-full max-w-[360px] sm:max-w-[420px] z-50",
              isOpen ? "pointer-events-auto" : "pointer-events-none",
            )}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={dialogTitleId}
              aria-hidden={!isOpen || undefined}
              className={cn(
                "origin-bottom will-change-transform rounded-3xl border p-4 max-h-[75dvh] overflow-y-auto shadow-2xl backdrop-blur-2xl",
                isOpen ? "animate-macos-popup-in" : "animate-macos-popup-out",
              )}
              style={{
                borderColor: "var(--border)",
                backgroundColor:
                  "color-mix(in oklab, var(--card) 96%, var(--fg) 4%)",
                boxShadow:
                  "0 20px 40px -8px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.05)",
              }}
            >
              <div
                className="flex items-center justify-between px-1 pb-2.5 mb-3 border-b"
                style={{ borderColor: "var(--border)" }}
              >
                <span
                  id={dialogTitleId}
                  className="text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--muted)" }}
                >
                  {admin ? "Semua Menu" : "Menu Lainnya"}
                </span>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={closeMenu}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[color:var(--muted)] hover:bg-[var(--hover)] hover:text-[color:var(--fg)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
                  aria-label="Tutup menu"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-4">
                {!isCentralKitchen && inventoryEnabled && (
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
                      onClick={closeMenu}
                      className={cn(
                        "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                        activeModule === "ops"
                          ? "bg-brand text-white"
                          : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
                      )}
                    >
                      <LayoutDashboard size={14} aria-hidden="true" />
                      <span>Omset &amp; Ops</span>
                    </Link>
                    <Link
                      href="/inventory"
                      prefetch={false}
                      role="tab"
                      aria-selected={activeModule === "inventory"}
                      onClick={closeMenu}
                      className={cn(
                        "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                        activeModule === "inventory"
                          ? "bg-brand text-white"
                          : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
                      )}
                    >
                      <Boxes size={14} aria-hidden="true" />
                      <span>Stok &amp; Produksi</span>
                    </Link>
                  </div>
                )}
                {indexedSections.map((section) => (
                  <div key={section.id}>
                    <div
                      className="px-1 mb-2 text-[11px] font-semibold uppercase tracking-wider"
                      style={{ color: "var(--muted)" }}
                    >
                      {section.label}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {section.items.map(({ item, globalIndex }) => {
                        const Icon = ICON_MAP[item.icon];
                        const isActive = isRouteActive(pathname, item.href);
                        const badge =
                          item.badgeKey === "pendingStatements"
                            ? pendingStatementsBadge
                            : item.badgeKey === "pendingTransfers"
                              ? pendingTransfersBadge
                              : null;

                        const baseHref = hrefWithCurrentOrPersistentParams(
                          item.href,
                          pathname,
                          searchParams,
                        );
                        const linkHref =
                          mounted && !isActive
                            ? getRememberedHref(item.href, baseHref)
                            : baseHref;

                        return (
                          <Link
                            key={item.href}
                            href={linkHref}
                            prefetch={false}
                            onPointerDown={(e) => {
                              triggerPointerPrefetch(router, linkHref, {
                                pointerType: e.pointerType,
                                button: e.button,
                              });
                            }}
                            onNavigate={() => {
                              if (
                                typeof window !== "undefined" &&
                                shouldStartNavProgress({
                                  href: linkHref,
                                  currentUrl: window.location.href,
                                })
                              ) {
                                startPendingPopupNav();
                              }
                            }}
                            onClick={closeMenu}
                            aria-current={isActive ? "page" : undefined}
                            className={cn(
                              "group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                              isOpen && "animate-macos-item-in",
                            )}
                            style={
                              isOpen
                                ? {
                                    animationDelay: `${Math.min(globalIndex, 10) * 20 + 40}ms`,
                                  }
                                : undefined
                            }
                          >
                            <MobilePopupItemContent
                              Icon={Icon}
                              label={item.label}
                              isActive={isActive}
                              badge={badge}
                              pendingCount={
                                item.badgeKey === "pendingTransfers"
                                  ? pendingTransfersCount
                                  : pendingStatementsCount
                              }
                            />
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Main Floating Capsule Navbar */}
        <div
          className="pointer-events-auto flex items-center justify-between h-[68px] px-3 py-1.5 rounded-full border shadow-2xl backdrop-blur-xl transition-all"
          style={{
            borderColor: "var(--border)",
            backgroundColor:
              "color-mix(in oklab, var(--card) 95%, var(--fg) 5%)",
            boxShadow:
              "0 10px 32px -4px rgba(0,0,0,0.3), 0 2px 8px -1px rgba(0,0,0,0.14)",
          }}
        >
          {/* Left Tabs */}
          <div className="flex items-center justify-around flex-1 h-full">
            {leftTabs.map(renderTab)}
          </div>

          {/* Central Menu Toggle Button */}
          <div className="flex items-center justify-center px-2">
            <button
              ref={triggerRef}
              type="button"
              onClick={toggleMenu}
              aria-label={isOpen ? "Tutup semua menu" : "Buka semua menu"}
              aria-expanded={isOpen}
              aria-busy={isPendingPopupNav && !isOpen ? true : undefined}
              className={cn(
                "relative flex flex-col items-center justify-center h-12 w-12 rounded-full bg-brand hover:bg-red-700 text-white shadow-lg shadow-red-900/35 transition-all duration-200 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)]",
                isOpen && "bg-red-700 ring-2 ring-red-400/50",
                isPendingPopupNav &&
                  !isOpen &&
                  "ring-2 ring-red-400/80 ring-offset-2 ring-offset-[var(--card)]",
                isSubMenuRouteActive &&
                  !isOpen &&
                  !isPendingPopupNav &&
                  "ring-2 ring-red-500 ring-offset-2 dark:ring-offset-slate-900",
              )}
            >
              <span className="relative flex h-6 w-6 items-center justify-center" aria-hidden="true">
                {isPendingPopupNav && !isOpen ? (
                  <Loader2
                    size={21}
                    strokeWidth={2.4}
                    className="motion-safe:animate-spin"
                  />
                ) : (
                  <>
                    <LayoutGrid
                      size={21}
                      strokeWidth={2.2}
                      className={cn(
                        "absolute transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]",
                        isOpen
                          ? "opacity-0 rotate-90 scale-50"
                          : "opacity-100 rotate-0 scale-100",
                      )}
                    />
                    <X
                      size={22}
                      strokeWidth={2.5}
                      className={cn(
                        "absolute transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]",
                        isOpen
                          ? "opacity-100 rotate-0 scale-100"
                          : "opacity-0 -rotate-90 scale-50",
                      )}
                    />
                  </>
                )}
              </span>
              {pendingBadge && !isOpen && (
                <span
                  aria-label={`${activePendingCount} menunggu tindakan`}
                  className="absolute -right-1 -top-1 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[var(--card)]"
                >
                  {pendingBadge}
                </span>
              )}
            </button>
          </div>

          {/* Right Tabs */}
          <div className="flex items-center justify-around flex-1 h-full">
            {rightTabs.map(renderTab)}
          </div>
        </div>
      </nav>
    </>
  );
}

function MobileBottomTabContent({
  Icon,
  label,
  isActive,
  badge,
}: {
  Icon: LucideIcon;
  label: string;
  isActive: boolean;
  badge?: string | null;
}) {
  const { pending } = useLinkStatus();
  const showPending = pending && !isActive;
  const highlighted = isActive || showPending;

  return (
    <span
      aria-busy={showPending || undefined}
      className={cn(
        "relative flex flex-col items-center justify-center gap-1 w-full h-full py-1.5 px-1 rounded-full transition-all duration-200 active:scale-90",
        highlighted
          ? "text-red-700 dark:text-red-300 font-semibold"
          : "text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200",
      )}
    >
      <span className="relative inline-flex">
        {showPending ? (
          <Loader2
            size={22}
            className="motion-safe:animate-spin"
            strokeWidth={2.2}
            aria-hidden="true"
          />
        ) : (
          <Icon
            size={22}
            className={cn(
              "transition-transform duration-200",
              isActive && "scale-110",
            )}
            strokeWidth={isActive ? 2.5 : 1.85}
          />
        )}
        {badge && (
          <span
            aria-hidden="true"
            className="absolute -right-2.5 -top-1.5 inline-flex min-w-[16px] h-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white ring-2 ring-[var(--card)]"
          >
            {badge}
          </span>
        )}
      </span>
      <span className="text-[11px] font-medium leading-none truncate max-w-full">
        {label}
      </span>
      {highlighted && (
        <span
          className={cn(
            "absolute top-1 left-1/2 -translate-x-1/2 w-5 h-0.5 rounded-full bg-red-600 dark:bg-red-400 shadow-sm shadow-red-500/50",
            showPending && "motion-safe:animate-pulse",
          )}
        />
      )}
    </span>
  );
}

function MobilePopupItemContent({
  Icon,
  label,
  isActive,
  badge,
  pendingCount,
}: {
  Icon: LucideIcon;
  label: string;
  isActive: boolean;
  badge: string | null;
  pendingCount: number;
}) {
  const { pending } = useLinkStatus();
  const showPending = pending && !isActive;
  const highlighted = isActive || showPending;

  return (
    <span
      aria-busy={showPending || undefined}
      className={cn(
        "relative flex flex-col items-center justify-start p-2 rounded-2xl transition-all duration-150 active:scale-90",
        highlighted
          ? "bg-red-500/15 text-red-700 dark:text-red-300 font-semibold"
          : "hover:bg-[var(--hover)] text-slate-700 dark:text-slate-200",
      )}
    >
      <div
        className={cn(
          "relative h-11 w-11 rounded-2xl flex items-center justify-center mb-1.5 transition-transform group-hover:scale-105",
          highlighted
            ? "bg-brand text-white shadow-md shadow-red-900/30"
            : "bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-300",
        )}
      >
        {showPending ? (
          <Loader2
            size={21}
            className="motion-safe:animate-spin"
            strokeWidth={2.3}
            aria-hidden="true"
          />
        ) : (
          <Icon size={21} strokeWidth={isActive ? 2.5 : 1.85} />
        )}
        {badge && (
          <span
            aria-label={`${pendingCount} menunggu tindakan`}
            className="absolute -right-1.5 -top-1.5 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[var(--card)]"
          >
            {badge}
          </span>
        )}
      </div>
      <span className="text-[11px] leading-tight text-center font-medium line-clamp-2">
        {label}
      </span>
    </span>
  );
}
