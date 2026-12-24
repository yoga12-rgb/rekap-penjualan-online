"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  LayoutDashboard,
  ReceiptText,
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
  Plus,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useScrollLock } from "@/lib/useScrollLock";
import { hrefWithCurrentOrPersistentParams } from "@/lib/urlParams";

type MainTab = {
  href: string;
  label: string;
  icon: LucideIcon;
};

type QuickItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

export function MobileNavbar({ isAdmin }: { isAdmin?: boolean }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isOpen, setIsOpen] = useState(false);
  useScrollLock(isOpen);

  // Close popup automatically whenever route/params change
  useEffect(() => {
    setIsOpen(false);
  }, [pathname, searchParams]);

  // Close on Escape key
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setIsOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const leftTabs: MainTab[] = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/transactions", label: "Transaksi", icon: ReceiptText },
  ];

  const rightTabs: MainTab[] = isAdmin
    ? [
        { href: "/reports/matrix", label: "Matriks", icon: Table },
        { href: "/surveys", label: "Survey", icon: ClipboardList },
      ]
    : [
        { href: "/surveys", label: "Survey", icon: ClipboardList },
        { href: "/tiktok", label: "TikTok", icon: Clapperboard },
      ];

  // Quick Action items inside popup
  const quickItems: QuickItem[] = isAdmin
    ? [
        { href: "/tiktok", label: "TikTok", icon: Clapperboard },
        { href: "/bundling", label: "Bundling", icon: Gift },
        { href: "/statements", label: "Berita Acara", icon: FileSignature },
        { href: "/ad-costs", label: "Iklan", icon: Megaphone },
        { href: "/masters/products", label: "Produk", icon: Package },
        { href: "/masters/outlets", label: "Outlet", icon: Store },
        { href: "/masters/merchants", label: "Merchant", icon: UtensilsCrossed },
        { href: "/masters/users", label: "Kasir", icon: Users },
        { href: "/masters/user-presence", label: "Online", icon: Activity },
        { href: "/masters/surveys", label: "Survey", icon: ClipboardList },
      ]
    : [
        { href: "/bundling", label: "Bundling", icon: Gift },
        { href: "/statements", label: "Berita Acara", icon: FileSignature },
        { href: "/ad-costs", label: "Biaya Iklan", icon: Megaphone },
      ];

  const isSubMenuRouteActive =
    pathname.startsWith("/ad-costs") ||
    pathname.startsWith("/masters") ||
    pathname.startsWith("/bundling") ||
    pathname.startsWith("/statements") ||
    (Boolean(isAdmin) && pathname.startsWith("/tiktok"));

  function renderTab(tab: MainTab) {
    const isActive =
      pathname === tab.href ||
      (tab.href !== "/" && pathname.startsWith(tab.href + "/"));

    return (
      <Link
        key={tab.href}
        href={hrefWithCurrentOrPersistentParams(
          tab.href,
          pathname,
          searchParams,
        )}
        prefetch={false}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "relative flex flex-col items-center justify-center gap-1 flex-1 min-w-0 h-full py-1.5 px-1 rounded-full transition-all duration-200 active:scale-90",
          isActive
            ? "text-red-700 dark:text-red-300 font-semibold"
            : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200",
        )}
      >
        <tab.icon
          size={23}
          className={cn(
            "transition-transform duration-200",
            isActive && "scale-110",
          )}
          strokeWidth={isActive ? 2.5 : 1.85}
        />
        <span className="text-[11px] font-medium leading-none truncate max-w-full">
          {tab.label}
        </span>
        {isActive && (
          <span className="absolute top-1 left-1/2 -translate-x-1/2 w-5 h-0.5 rounded-full bg-red-600 dark:bg-red-400 shadow-sm shadow-red-500/50" />
        )}
      </Link>
    );
  }

  return (
    <>
      {/* Backdrop overlay when sub-menu is open */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] md:hidden transition-opacity"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      <nav
        aria-label="Navigasi Mobile Bawah"
        className="md:hidden fixed left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-[460px] z-50 pointer-events-none"
        style={{ bottom: "calc(0.875rem + env(safe-area-inset-bottom, 0px))" }}
      >
        {/* Quick Hub Popup (Floating Capsule Above) */}
        {isOpen && (
          <div className="absolute bottom-full mb-3 left-1/2 -translate-x-1/2 w-full max-w-[350px] sm:max-w-[420px] z-50 pointer-events-auto transition-all duration-200 ease-out origin-bottom">
            <div
              className="rounded-3xl border p-4 shadow-2xl backdrop-blur-2xl"
              style={{
                borderColor: "var(--border)",
                backgroundColor:
                  "color-mix(in oklab, var(--card) 96%, var(--fg) 4%)",
                boxShadow:
                  "0 20px 40px -8px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.05)",
              }}
            >
              <div
                className="flex items-center justify-between px-1 pb-2.5 mb-2.5 border-b"
                style={{ borderColor: "var(--border)" }}
              >
                <span
                  className="text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--muted)" }}
                >
                  {isAdmin ? "Menu Lainnya" : "Pintasan Menu"}
                </span>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1 rounded-full text-[color:var(--muted)] hover:bg-[var(--hover)] hover:text-[color:var(--fg)] transition-colors"
                  aria-label="Tutup menu"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {quickItems.map((item) => {
                  const isActive =
                    pathname === item.href ||
                    (item.href !== "/" && pathname.startsWith(item.href + "/"));

                  return (
                    <Link
                      key={item.href}
                      href={hrefWithCurrentOrPersistentParams(
                        item.href,
                        pathname,
                        searchParams,
                      )}
                      prefetch={false}
                      onClick={() => setIsOpen(false)}
                      className={cn(
                        "group flex flex-col items-center justify-center p-2 rounded-2xl transition-all duration-150 active:scale-90",
                        isActive
                          ? "bg-red-500/15 text-red-700 dark:text-red-300 font-semibold"
                          : "hover:bg-[var(--hover)] text-slate-700 dark:text-slate-200",
                      )}
                    >
                      <div
                        className={cn(
                          "h-11 w-11 rounded-2xl flex items-center justify-center mb-1 transition-transform group-hover:scale-105",
                          isActive
                            ? "bg-brand text-white shadow-md shadow-red-900/30"
                            : "bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-300",
                        )}
                      >
                        <item.icon
                          size={21}
                          strokeWidth={isActive ? 2.5 : 1.85}
                        />
                      </div>
                      <span className="text-[11px] leading-tight text-center truncate max-w-full font-medium">
                        {item.label}
                      </span>
                    </Link>
                  );
                })}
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

          {/* Central Expandable Toggle Button (+) */}
          <div className="flex items-center justify-center px-2">
            <button
              type="button"
              onClick={() => setIsOpen((prev) => !prev)}
              aria-label={isOpen ? "Tutup menu lainnya" : "Buka menu lainnya"}
              aria-expanded={isOpen}
              className={cn(
                "relative flex items-center justify-center h-12 w-12 rounded-full bg-brand hover:bg-red-700 text-white shadow-lg shadow-red-900/35 transition-all duration-200 active:scale-90",
                isOpen && "bg-red-700 ring-2 ring-red-400/50",
                isSubMenuRouteActive &&
                  !isOpen &&
                  "ring-2 ring-red-500 ring-offset-2 dark:ring-offset-slate-900",
              )}
            >
              <Plus
                size={25}
                strokeWidth={2.5}
                className={cn(
                  "transition-transform duration-300 ease-in-out",
                  isOpen && "rotate-45",
                )}
              />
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
