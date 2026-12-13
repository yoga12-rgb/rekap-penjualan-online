"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useScrollLock } from "@/lib/useScrollLock";
import {
  LayoutDashboard,
  ReceiptText,
  ClipboardList,
  Clapperboard,
  Gift,
  Store,
  UtensilsCrossed,
  Package,
  Users,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Megaphone,
  Activity,
  Table,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  SIDEBAR_PARAM,
  hrefWithCurrentOrPersistentParams,
} from "@/lib/urlParams";

const SIDEBAR_STORAGE_KEY = "rajaklana_sidebar";

type Item = { href: string; label: string; icon: LucideIcon; adminOnly?: boolean };

const MAIN: Item[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/transactions", label: "Transaksi", icon: ReceiptText },
  { href: "/ad-costs", label: "Biaya Iklan", icon: Megaphone },
  { href: "/surveys", label: "Survey", icon: ClipboardList },
  { href: "/tiktok", label: "Konten TikTok", icon: Clapperboard },
  { href: "/bundling", label: "Promo Bundling", icon: Gift },
  { href: "/reports/matrix", label: "Matriks Omset", icon: Table, adminOnly: true },
];

const MASTERS: Item[] = [
  { href: "/masters/outlets", label: "Outlet", icon: Store },
  { href: "/masters/merchants", label: "Food Merchant", icon: UtensilsCrossed },
  { href: "/masters/products", label: "Produk & Varian", icon: Package },
  { href: "/masters/surveys", label: "Survey", icon: ClipboardList },
  { href: "/masters/users", label: "Akun Kasir", icon: Users },
  { href: "/masters/user-presence", label: "User Online", icon: Activity },
];

export function Sidebar({
  isAdmin,
}: {
  isAdmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useScrollLock(open);
  const pathname = usePathname();

  useEffect(() => {
    try {
      const urlSidebar = new URLSearchParams(window.location.search).get(SIDEBAR_PARAM);
      if (urlSidebar === "collapsed") {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, "collapsed");
        setCollapsed(true);
        return;
      }
      setCollapsed(localStorage.getItem(SIDEBAR_STORAGE_KEY) === "collapsed");
    } catch {
      // Abaikan jika storage tidak tersedia
    }
  }, []);

  // Expose fungsi openSidebar via custom DOM event (dipakai MobileNavbar)
  useEffect(() => {
    function onOpenSidebar() {
      setOpen(true);
    }
    window.addEventListener("sidebar:open", onOpenSidebar);
    return () => window.removeEventListener("sidebar:open", onOpenSidebar);
  }, []);

  // Tutup drawer saat navigasi.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);


  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "collapsed" : "expanded");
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

  return (
    <>
      {open && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/50"
          onClick={() => setOpen(false)}
          aria-hidden
        />
      )}

      <aside
        className={cn(
          "z-50 w-64 shrink-0 border-r flex flex-col h-screen",
          "fixed inset-y-0 left-0 transition-[transform,width] duration-200",
          "md:sticky md:inset-y-auto md:top-0 md:translate-x-0",
          collapsed ? "md:w-20" : "md:w-60",
          open ? "translate-x-0" : "-translate-x-full",
        )}
        style={{
          borderColor: "var(--border)",
          backgroundColor: "var(--card)",
          boxShadow: "var(--shadow-control)",
        }}
      >
        <div
          className={cn(
            "p-4 border-b flex items-center justify-between gap-2",
            collapsed && "md:px-3 md:justify-center",
          )}
          style={{ borderColor: "var(--border)" }}
        >
          <div className={cn(collapsed && "md:hidden")}>
            <div className="font-bold text-lg leading-tight">Rajaklana</div>
            <div className="text-xs" style={{ color: "var(--muted)" }}>
              Sales Recap
            </div>
          </div>
          <button
            onClick={toggleCollapsed}
            className="hidden md:inline-flex btn-ghost h-9 w-9 p-0"
            aria-label={collapsed ? "Tampilkan sidebar" : "Sembunyikan sidebar"}
            title={collapsed ? "Tampilkan sidebar" : "Sembunyikan sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <PanelLeftClose size={18} />
            )}
          </button>
          <button
            onClick={() => setOpen(false)}
            className="md:hidden btn-ghost"
            aria-label="Tutup menu"
          >
            <X size={18} />
          </button>
        </div>
        <nav className="p-2 text-sm flex-1 overflow-y-auto">
          {MAIN.filter((it) => !it.adminOnly || isAdmin).map((it) => (
            <NavItem key={it.href} collapsed={collapsed} {...it} />
          ))}
          {isAdmin && (
            <>
              <div
                className={cn(
                  "px-3 pt-4 pb-1 text-xs font-semibold uppercase",
                  collapsed && "md:px-0 md:text-center",
                )}
                style={{ color: "var(--muted)" }}
              >
                <span className={cn(collapsed && "md:hidden")}>
                  Master Data
                </span>
                <span
                  className={cn(
                    "hidden",
                    collapsed &&
                      "md:mx-auto md:block md:h-px md:w-8 md:bg-[var(--border)]",
                  )}
                  aria-hidden
                />
              </div>
              {MASTERS.map((it) => (
                <NavItem key={it.href} collapsed={collapsed} {...it} />
              ))}
            </>
          )}
        </nav>
        <div
          className={cn("border-t p-3 text-[11px]", collapsed && "md:hidden")}
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          Copyright {new Date().getFullYear()} Rajaklana
        </div>
      </aside>
    </>
  );
}

function NavItem({
  href,
  label,
  icon: Icon,
  collapsed,
}: Item & { collapsed: boolean }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const active = pathname === href || pathname.startsWith(href + "/");
  return (
    <Link
      href={hrefWithCurrentOrPersistentParams(href, pathname, searchParams)}
      title={collapsed ? label : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2.5 rounded-md px-3 py-2 transition",
        collapsed && "md:justify-center md:px-2",
        active
          ? "bg-red-50 text-red-700 font-medium dark:bg-red-900/30 dark:text-red-300"
          : "hover:bg-[var(--hover)]",
      )}
      style={!active ? { color: "var(--fg)" } : undefined}
    >
      <Icon
        size={18}
        className={active ? "text-red-600 dark:text-red-300" : ""}
        style={!active ? { color: "var(--muted)" } : undefined}
      />
      <span className={cn(collapsed && "md:hidden")}>{label}</span>
    </Link>
  );
}
