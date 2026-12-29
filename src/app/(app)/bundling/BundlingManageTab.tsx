"use client";

import { useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Download,
  Gift,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/Toast";
import { cn, formatIDR } from "@/lib/utils";
import {
  createBundlingCashier,
  createBundlingPackage,
  deleteBundlingCashier,
  deleteBundlingPackage,
  importBundlingCashiers,
  toggleBundlingCashierActive,
  toggleBundlingPackageActive,
  updateBundlingCashier,
  updateBundlingPackage,
} from "./actions";
import {
  filterBundlingCashiers,
  filterBundlingPackages,
  formatNumberInput,
  type BundlingActiveStatusFilter,
  type BundlingCashier,
  type BundlingManageSubTab,
  type BundlingPackage,
} from "./bundlingData";

type Option = { id: string; name: string };

const SUB_TAB_ORDER: readonly BundlingManageSubTab[] = ["cashiers", "packages"];

function ActiveStatusDot({ active }: { active: boolean }) {
  if (active) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap text-emerald-700 dark:text-emerald-300">
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
          aria-hidden
        />
        Aktif
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
      style={{ color: "var(--muted)" }}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500"
        aria-hidden
      />
      Nonaktif
    </span>
  );
}

function StatusFilterPill({
  active = false,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
        active
          ? "border-brand bg-brand text-white hover:bg-brand/90"
          : "border-[color:var(--border)] bg-transparent text-[color:var(--fg)] hover:bg-[color:var(--hover)]",
      )}
    >
      {children}
    </button>
  );
}

function ManageSubTabBar({
  baseId,
  activeTab,
  cashierCount,
  packageCount,
  onChange,
}: {
  baseId: string;
  activeTab: BundlingManageSubTab;
  cashierCount: number;
  packageCount: number;
  onChange: (next: BundlingManageSubTab) => void;
}) {
  const tabRefs = useRef<
    Partial<Record<BundlingManageSubTab, HTMLButtonElement | null>>
  >({});

  const items: Array<{
    key: BundlingManageSubTab;
    label: string;
    icon: typeof Users;
    count: number;
  }> = [
    { key: "cashiers", label: "Daftar Kasir", icon: Users, count: cashierCount },
    {
      key: "packages",
      label: "Paket Bundling",
      icon: Gift,
      count: packageCount,
    },
  ];

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) {
    let nextIndex = currentIndex;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % SUB_TAB_ORDER.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (currentIndex - 1 + SUB_TAB_ORDER.length) % SUB_TAB_ORDER.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = SUB_TAB_ORDER.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const targetKey = SUB_TAB_ORDER[nextIndex];
    onChange(targetKey);
    tabRefs.current[targetKey]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label="Bagian Kelola Bundling"
      className="flex items-center gap-1 overflow-x-auto border-b px-2 pt-1.5 sm:px-4"
      style={{ borderColor: "var(--border)" }}
    >
      {items.map((item, index) => {
        const Icon = item.icon;
        const active = activeTab === item.key;
        return (
          <button
            key={item.key}
            ref={(el) => {
              tabRefs.current[item.key] = el;
            }}
            id={`${baseId}-tab-${item.key}`}
            type="button"
            role="tab"
            tabIndex={active ? 0 : -1}
            aria-selected={active}
            aria-controls={`${baseId}-panel-${item.key}`}
            onClick={() => onChange(item.key)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={cn(
              "inline-flex min-h-[44px] shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/60",
              active
                ? "border-brand text-slate-950 dark:border-red-400 dark:text-white"
                : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200",
            )}
          >
            <Icon size={15} className="shrink-0" aria-hidden />
            <span>{item.label}</span>
            <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold leading-none text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
              {item.count.toLocaleString("id-ID")}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ManageFilterToolbar({
  showOutletFilter,
  outlets,
  outletFilter,
  onOutletFilterChange,
  searchQuery,
  onSearchQueryChange,
  searchPlaceholder,
  statusFilter,
  onStatusFilterChange,
  totalCount,
  activeCount,
  inactiveCount,
}: {
  showOutletFilter: boolean;
  outlets: Option[];
  outletFilter: string;
  onOutletFilterChange: (value: string) => void;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  searchPlaceholder: string;
  statusFilter: BundlingActiveStatusFilter;
  onStatusFilterChange: (value: BundlingActiveStatusFilter) => void;
  totalCount: number;
  activeCount: number;
  inactiveCount: number;
}) {
  const searchId = useId();
  const outletFilterId = useId();

  return (
    <div className="rounded-xl bg-slate-50/90 p-2.5 sm:p-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between dark:bg-slate-800/45">
      <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center min-w-0">
        <div className="relative flex-1 min-w-0">
          <label className="sr-only" htmlFor={searchId}>
            {searchPlaceholder}
          </label>
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
            aria-hidden
          />
          <input
            id={searchId}
            type="search"
            className={cn("input pl-9 h-9", searchQuery && "pr-9")}
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => onSearchQueryChange("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-[var(--hover)] hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 dark:text-slate-400 dark:hover:text-white"
            >
              <X size={13} aria-hidden />
            </button>
          )}
        </div>

        {showOutletFilter && (
          <div className="min-w-0 sm:w-52">
            <label className="sr-only" htmlFor={outletFilterId}>
              Filter Outlet
            </label>
            <select
              id={outletFilterId}
              className="input h-9"
              value={outletFilter}
              onChange={(e) => onOutletFilterChange(e.target.value)}
            >
              <option value="">Semua outlet</option>
              {outlets.map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {outlet.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        <StatusFilterPill
          active={statusFilter === "all"}
          onClick={() => onStatusFilterChange("all")}
        >
          Semua ({totalCount.toLocaleString("id-ID")})
        </StatusFilterPill>
        <StatusFilterPill
          active={statusFilter === "active"}
          onClick={() => onStatusFilterChange("active")}
        >
          Aktif ({activeCount.toLocaleString("id-ID")})
        </StatusFilterPill>
        <StatusFilterPill
          active={statusFilter === "inactive"}
          onClick={() => onStatusFilterChange("inactive")}
        >
          Nonaktif ({inactiveCount.toLocaleString("id-ID")})
        </StatusFilterPill>
      </div>
    </div>
  );
}

function CashiersPanel({
  role,
  myOutletId,
  scopedCount,
  cashiers,
  pending,
  hasActiveFilters,
  onResetFilters,
  onCreate,
  onEdit,
  onToggle,
  onDelete,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  scopedCount: number;
  cashiers: BundlingCashier[];
  pending: boolean;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  onCreate: () => void;
  onEdit: (cashier: BundlingCashier) => void;
  onToggle: (cashier: BundlingCashier) => void;
  onDelete: (cashier: BundlingCashier) => void;
}) {
  if (scopedCount === 0) {
    return (
      <EmptyState
        embedded
        icon={Users}
        title="Belum ada daftar kasir"
        description="Tambahkan nama kasir atau klik Import Tim / Akun Kasir."
        action={
          <button
            type="button"
            className="btn-primary"
            onClick={onCreate}
            disabled={role === "kasir" && !myOutletId}
          >
            <Plus size={15} aria-hidden />
            Tambah Kasir
          </button>
        }
      />
    );
  }

  if (cashiers.length === 0) {
    return (
      <EmptyState
        embedded
        icon={Search}
        title="Tidak ada hasil yang cocok"
        description="Ubah kata kunci pencarian atau filter status untuk melihat kasir lainnya."
        action={
          hasActiveFilters ? (
            <button type="button" className="btn-outline" onClick={onResetFilters}>
              Reset Filter
            </button>
          ) : undefined
        }
      />
    );
  }

  return (
    <>
      {/* Kartu mobile */}
      <div className="space-y-2 sm:hidden">
        {cashiers.map((c) => (
          <div
            key={c.id}
            className="rounded-xl bg-slate-50/90 p-3 space-y-2.5 dark:bg-slate-800/45"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="font-bold text-sm text-slate-950 dark:text-white truncate">
                  {c.name}
                </div>
                <div
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                  style={{ color: "var(--muted)" }}
                >
                  {role === "super_admin" && c.outlets?.name && (
                    <span>
                      Outlet:{" "}
                      <span className="font-medium" style={{ color: "var(--fg)" }}>
                        {c.outlets.name}
                      </span>
                    </span>
                  )}
                  {c.profile_id && (
                    <span className="badge text-[11px]">
                      Terhubung Akun Login
                    </span>
                  )}
                </div>
              </div>
              <ActiveStatusDot active={c.is_active} />
            </div>

            <div
              className="flex items-center justify-between gap-2 border-t pt-2"
              style={{ borderColor: "var(--border)" }}
            >
              <button
                type="button"
                className="btn-outline h-8 px-2.5 text-xs"
                onClick={() => onToggle(c)}
                disabled={pending}
              >
                {c.is_active ? "Nonaktifkan" : "Aktifkan"}
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="btn-ghost h-8 w-8 p-0"
                  aria-label={`Edit ${c.name}`}
                  onClick={() => onEdit(c)}
                >
                  <Pencil size={15} aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn-ghost h-8 w-8 p-0 text-red-600 dark:text-red-400"
                  aria-label={`Hapus ${c.name}`}
                  onClick={() => onDelete(c)}
                >
                  <Trash2 size={15} aria-hidden />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Tabel tablet & desktop */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Nama Kasir</th>
              {role === "super_admin" && <th>Outlet</th>}
              <th>Status</th>
              <th className="text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {cashiers.map((c) => (
              <tr key={c.id}>
                <td>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-950 dark:text-white">
                      {c.name}
                    </span>
                    {c.profile_id && (
                      <span className="badge text-[11px]">
                        Terhubung Akun Login
                      </span>
                    )}
                  </div>
                </td>
                {role === "super_admin" && <td>{c.outlets?.name || "-"}</td>}
                <td>
                  <ActiveStatusDot active={c.is_active} />
                </td>
                <td className="text-right">
                  <div className="inline-flex items-center justify-end gap-1">
                    <button
                      type="button"
                      className="btn-outline h-8 px-2.5 text-xs"
                      onClick={() => onToggle(c)}
                      disabled={pending}
                    >
                      {c.is_active ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost h-8 w-8 p-0"
                      aria-label={`Edit ${c.name}`}
                      onClick={() => onEdit(c)}
                    >
                      <Pencil size={15} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost h-8 w-8 p-0 text-red-600 dark:text-red-400"
                      aria-label={`Hapus ${c.name}`}
                      onClick={() => onDelete(c)}
                    >
                      <Trash2 size={15} aria-hidden />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function PackagesPanel({
  role,
  totalCount,
  packages,
  pending,
  hasActiveFilters,
  onResetFilters,
  onCreate,
  onEdit,
  onToggle,
  onDelete,
}: {
  role: "super_admin" | "kasir";
  totalCount: number;
  packages: BundlingPackage[];
  pending: boolean;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  onCreate: () => void;
  onEdit: (pkg: BundlingPackage) => void;
  onToggle: (pkg: BundlingPackage) => void;
  onDelete: (pkg: BundlingPackage) => void;
}) {
  if (totalCount === 0) {
    return (
      <EmptyState
        embedded
        icon={Gift}
        title="Belum ada paket bundling"
        description={
          role === "super_admin"
            ? "Tambahkan paket bundling pertama beserta nominal potongannya."
            : "Hubungi Super Admin untuk menambahkan paket promo."
        }
        action={
          role === "super_admin" ? (
            <button type="button" className="btn-primary" onClick={onCreate}>
              <Plus size={15} aria-hidden />
              Tambah Paket Bundling
            </button>
          ) : undefined
        }
      />
    );
  }

  if (packages.length === 0) {
    return (
      <EmptyState
        embedded
        icon={Search}
        title="Tidak ada hasil yang cocok"
        description="Ubah kata kunci pencarian atau filter status untuk melihat paket lainnya."
        action={
          hasActiveFilters ? (
            <button type="button" className="btn-outline" onClick={onResetFilters}>
              Reset Filter
            </button>
          ) : undefined
        }
      />
    );
  }

  return (
    <>
      {/* Kartu mobile */}
      <div className="space-y-2 sm:hidden">
        {packages.map((pkg) => (
          <div
            key={pkg.id}
            className="rounded-xl bg-slate-50/90 p-3 space-y-2.5 dark:bg-slate-800/45"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="font-bold text-sm leading-snug text-slate-950 dark:text-white">
                  {pkg.name}
                </div>
                {pkg.description && (
                  <div className="text-xs" style={{ color: "var(--muted)" }}>
                    {pkg.description}
                  </div>
                )}
              </div>
              <ActiveStatusDot active={pkg.is_active} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-0.5 font-bold tabular-nums text-red-800 dark:bg-red-900/40 dark:text-red-200">
                Potongan: {formatIDR(Number(pkg.discount_amount))}
              </span>
              <span className="tabular-nums" style={{ color: "var(--muted)" }}>
                Urutan: {pkg.sort_order}
              </span>
            </div>

            {role === "super_admin" && (
              <div
                className="flex items-center justify-between gap-2 border-t pt-2"
                style={{ borderColor: "var(--border)" }}
              >
                <button
                  type="button"
                  className="btn-outline h-8 px-2.5 text-xs"
                  onClick={() => onToggle(pkg)}
                  disabled={pending}
                >
                  {pkg.is_active ? "Nonaktifkan" : "Aktifkan"}
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="btn-ghost h-8 w-8 p-0"
                    aria-label={`Edit paket ${pkg.name}`}
                    onClick={() => onEdit(pkg)}
                  >
                    <Pencil size={15} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn-ghost h-8 w-8 p-0 text-red-600 dark:text-red-400"
                    aria-label={`Hapus paket ${pkg.name}`}
                    onClick={() => onDelete(pkg)}
                  >
                    <Trash2 size={15} aria-hidden />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Tabel tablet & desktop */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Nama Paket</th>
              <th className="text-right">Potongan</th>
              <th className="text-center">Urutan</th>
              <th>Status</th>
              {role === "super_admin" && <th className="text-right">Aksi</th>}
            </tr>
          </thead>
          <tbody>
            {packages.map((pkg) => (
              <tr key={pkg.id}>
                <td>
                  <div className="font-semibold text-slate-950 dark:text-white">
                    {pkg.name}
                  </div>
                  {pkg.description && (
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      {pkg.description}
                    </div>
                  )}
                </td>
                <td className="text-right font-bold tabular-nums text-red-700 dark:text-red-300 whitespace-nowrap">
                  {formatIDR(Number(pkg.discount_amount))}
                </td>
                <td className="text-center tabular-nums">{pkg.sort_order}</td>
                <td>
                  <ActiveStatusDot active={pkg.is_active} />
                </td>
                {role === "super_admin" && (
                  <td className="text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button
                        type="button"
                        className="btn-outline h-8 px-2.5 text-xs"
                        onClick={() => onToggle(pkg)}
                        disabled={pending}
                      >
                        {pkg.is_active ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost h-8 w-8 p-0"
                        aria-label={`Edit paket ${pkg.name}`}
                        onClick={() => onEdit(pkg)}
                      >
                        <Pencil size={15} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost h-8 w-8 p-0 text-red-600 dark:text-red-400"
                        aria-label={`Hapus paket ${pkg.name}`}
                        onClick={() => onDelete(pkg)}
                      >
                        <Trash2 size={15} aria-hidden />
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function BundlingManageTab({
  role,
  myOutletId,
  outlets,
  packages,
  cashiers,
  loadError,
  initialOutletFilter,
  onReload,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  packages: BundlingPackage[];
  cashiers: BundlingCashier[];
  loadError: string | null;
  initialOutletFilter: string;
  onReload: () => void;
}) {
  const router = useRouter();
  const baseId = useId();
  const [activeSubTab, setActiveSubTab] =
    useState<BundlingManageSubTab>("cashiers");
  const [outletFilter, setOutletFilter] = useState(
    role === "super_admin" ? initialOutletFilter : "",
  );
  const [cashierQuery, setCashierQuery] = useState("");
  const [cashierStatus, setCashierStatus] =
    useState<BundlingActiveStatusFilter>("all");
  const [packageQuery, setPackageQuery] = useState("");
  const [packageStatus, setPackageStatus] =
    useState<BundlingActiveStatusFilter>("all");

  const [cashierModalOpen, setCashierModalOpen] = useState(false);
  const [editingCashier, setEditingCashier] = useState<BundlingCashier | null>(
    null,
  );
  const [deletingCashier, setDeletingCashier] =
    useState<BundlingCashier | null>(null);

  const [packageModalOpen, setPackageModalOpen] = useState(false);
  const [editingPackage, setEditingPackage] = useState<BundlingPackage | null>(
    null,
  );
  const [deletingPackage, setDeletingPackage] =
    useState<BundlingPackage | null>(null);

  const [pending, startTransition] = useTransition();
  const [importPending, startImport] = useTransition();

  const scopedCashiers = useMemo(
    () =>
      cashiers.filter(
        (c) => !outletFilter || c.outlet_id === outletFilter,
      ),
    [cashiers, outletFilter],
  );

  const cashierActiveCount = useMemo(
    () => scopedCashiers.filter((c) => c.is_active).length,
    [scopedCashiers],
  );
  const packageActiveCount = useMemo(
    () => packages.filter((p) => p.is_active).length,
    [packages],
  );

  const filteredCashiers = useMemo(
    () =>
      filterBundlingCashiers(cashiers, {
        outletId: outletFilter,
        status: cashierStatus,
        query: cashierQuery,
      }),
    [cashiers, outletFilter, cashierStatus, cashierQuery],
  );
  const filteredPackages = useMemo(
    () =>
      filterBundlingPackages(packages, {
        status: packageStatus,
        query: packageQuery,
      }),
    [packages, packageStatus, packageQuery],
  );

  function openCreateCashier() {
    setEditingCashier(null);
    setCashierModalOpen(true);
  }

  function openEditCashier(cashier: BundlingCashier) {
    setEditingCashier(cashier);
    setCashierModalOpen(true);
  }

  function openCreatePackage() {
    setEditingPackage(null);
    setPackageModalOpen(true);
  }

  function openEditPackage(pkg: BundlingPackage) {
    setEditingPackage(pkg);
    setPackageModalOpen(true);
  }

  function handleImportCashiers() {
    startImport(async () => {
      const res = await importBundlingCashiers(outletFilter || undefined);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      if ((res?.importedCount ?? 0) > 0) {
        toast(
          `Berhasil mengimpor ${res.importedCount} nama kasir ke daftar bundling`,
          "success",
        );
        router.refresh();
      } else {
        toast("Semua tim & akun kasir pada cakupan ini sudah terdaftar", "info");
      }
    });
  }

  function handleToggleCashier(cashier: BundlingCashier) {
    startTransition(async () => {
      const res = await toggleBundlingCashierActive(
        cashier.id,
        !cashier.is_active,
      );
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        `${cashier.name} ${!cashier.is_active ? "diaktifkan" : "dinonaktifkan"}`,
        "success",
      );
      router.refresh();
    });
  }

  function handleConfirmDeleteCashier() {
    if (!deletingCashier) return;
    startTransition(async () => {
      const res = await deleteBundlingCashier(deletingCashier.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(`${deletingCashier.name} dihapus`, "success");
      setDeletingCashier(null);
      router.refresh();
    });
  }

  function handleTogglePackage(pkg: BundlingPackage) {
    startTransition(async () => {
      const res = await toggleBundlingPackageActive(pkg.id, !pkg.is_active);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        `Paket "${pkg.name}" ${!pkg.is_active ? "diaktifkan" : "dinonaktifkan"}`,
        "success",
      );
      router.refresh();
    });
  }

  function handleConfirmDeletePackage() {
    if (!deletingPackage) return;
    startTransition(async () => {
      const res = await deleteBundlingPackage(deletingPackage.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(`Paket "${deletingPackage.name}" dihapus`, "success");
      setDeletingPackage(null);
      router.refresh();
    });
  }

  if (loadError) {
    return (
      <ErrorState
        title="Data kasir & paket bundling gagal dimuat"
        message={loadError}
        onRetry={onReload}
        retryText="Muat ulang"
      />
    );
  }

  return (
    <div className="space-y-4">
      <section className="card overflow-hidden">
        <ManageSubTabBar
          baseId={baseId}
          activeTab={activeSubTab}
          cashierCount={scopedCashiers.length}
          packageCount={packages.length}
          onChange={setActiveSubTab}
        />

        <div
          id={`${baseId}-panel-${activeSubTab}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeSubTab}`}
          className="p-3 sm:p-4 space-y-3.5"
        >
          {activeSubTab === "cashiers" ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div>
                  <h2 className="text-base font-bold flex items-center gap-2 text-slate-950 dark:text-white">
                    <Users size={17} aria-hidden />
                    Daftar Kasir Bundling
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                    Nama kasir per outlet untuk pencatatan penjualan paket
                    bundling.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="btn-outline h-9 px-2.5 text-xs"
                    onClick={handleImportCashiers}
                    disabled={importPending || (role === "kasir" && !myOutletId)}
                    title="Ambil nama dari Tim Konten atau Akun Kasir"
                  >
                    <Download size={14} aria-hidden />
                    {importPending ? "Mengimpor..." : "Import Tim / Akun Kasir"}
                  </button>
                  <button
                    type="button"
                    className="btn-primary h-9 px-3 text-xs sm:text-sm"
                    onClick={openCreateCashier}
                    disabled={role === "kasir" && !myOutletId}
                  >
                    <Plus size={15} aria-hidden />
                    Tambah Kasir
                  </button>
                </div>
              </div>

              <ManageFilterToolbar
                showOutletFilter={role === "super_admin"}
                outlets={outlets}
                outletFilter={outletFilter}
                onOutletFilterChange={setOutletFilter}
                searchQuery={cashierQuery}
                onSearchQueryChange={setCashierQuery}
                searchPlaceholder="Cari nama kasir atau outlet..."
                statusFilter={cashierStatus}
                onStatusFilterChange={setCashierStatus}
                totalCount={scopedCashiers.length}
                activeCount={cashierActiveCount}
                inactiveCount={scopedCashiers.length - cashierActiveCount}
              />

              <CashiersPanel
                role={role}
                myOutletId={myOutletId}
                scopedCount={scopedCashiers.length}
                cashiers={filteredCashiers}
                pending={pending}
                hasActiveFilters={
                  Boolean(cashierQuery.trim()) || cashierStatus !== "all"
                }
                onResetFilters={() => {
                  setCashierQuery("");
                  setCashierStatus("all");
                }}
                onCreate={openCreateCashier}
                onEdit={openEditCashier}
                onToggle={handleToggleCashier}
                onDelete={setDeletingCashier}
              />
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div>
                  <h2 className="text-base font-bold flex items-center gap-2 text-slate-950 dark:text-white">
                    <Gift size={17} aria-hidden />
                    Master Paket Bundling
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                    {role === "super_admin"
                      ? "Kelola paket promo dan nominal potongan secara dinamis."
                      : "Daftar paket promo bundling aktif beserta nominal potongannya."}
                  </p>
                </div>
                {role === "super_admin" && (
                  <button
                    type="button"
                    className="btn-primary h-9 px-3 text-xs sm:text-sm"
                    onClick={openCreatePackage}
                  >
                    <Plus size={15} aria-hidden />
                    Tambah Paket
                  </button>
                )}
              </div>

              <ManageFilterToolbar
                showOutletFilter={false}
                outlets={outlets}
                outletFilter={outletFilter}
                onOutletFilterChange={setOutletFilter}
                searchQuery={packageQuery}
                onSearchQueryChange={setPackageQuery}
                searchPlaceholder="Cari nama paket atau keterangan..."
                statusFilter={packageStatus}
                onStatusFilterChange={setPackageStatus}
                totalCount={packages.length}
                activeCount={packageActiveCount}
                inactiveCount={packages.length - packageActiveCount}
              />

              <PackagesPanel
                role={role}
                totalCount={packages.length}
                packages={filteredPackages}
                pending={pending}
                hasActiveFilters={
                  Boolean(packageQuery.trim()) || packageStatus !== "all"
                }
                onResetFilters={() => {
                  setPackageQuery("");
                  setPackageStatus("all");
                }}
                onCreate={openCreatePackage}
                onEdit={openEditPackage}
                onToggle={handleTogglePackage}
                onDelete={setDeletingPackage}
              />
            </>
          )}
        </div>
      </section>

      <Modal
        open={cashierModalOpen}
        onClose={() => !pending && setCashierModalOpen(false)}
        title={editingCashier ? "Edit Kasir Bundling" : "Tambah Kasir Bundling"}
        size="md"
      >
        <CashierForm
          key={editingCashier?.id ?? "new-cashier"}
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          defaultOutletId={
            editingCashier?.outlet_id ||
            (role === "kasir"
              ? myOutletId ?? ""
              : outletFilter || outlets[0]?.id || "")
          }
          cashier={editingCashier}
          onDone={() => {
            setCashierModalOpen(false);
            setEditingCashier(null);
            router.refresh();
          }}
          onCancel={() => setCashierModalOpen(false)}
        />
      </Modal>

      <Modal
        open={packageModalOpen}
        onClose={() => !pending && setPackageModalOpen(false)}
        title={
          editingPackage ? "Edit Paket Bundling" : "Tambah Paket Bundling"
        }
        size="md"
      >
        <PackageForm
          key={editingPackage?.id ?? "new-package"}
          pkg={editingPackage}
          onDone={() => {
            setPackageModalOpen(false);
            setEditingPackage(null);
            router.refresh();
          }}
          onCancel={() => setPackageModalOpen(false)}
        />
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingCashier)}
        onClose={() => setDeletingCashier(null)}
        onConfirm={handleConfirmDeleteCashier}
        title="Hapus Kasir Bundling"
        busy={pending}
        message={
          deletingCashier && (
            <div className="space-y-1">
              <div className="font-semibold">
                Hapus {deletingCashier.name} dari daftar kasir bundling?
              </div>
              <div className="text-xs opacity-90">
                Jika sudah memiliki riwayat penjualan bundling, nonaktifkan saja
                agar data laporan tetap tersimpan.
              </div>
            </div>
          )
        }
      />

      <ConfirmDialog
        open={Boolean(deletingPackage)}
        onClose={() => setDeletingPackage(null)}
        onConfirm={handleConfirmDeletePackage}
        title="Hapus Paket Bundling"
        busy={pending}
        message={
          deletingPackage && (
            <div className="space-y-1">
              <div className="font-semibold">
                Hapus paket &quot;{deletingPackage.name}&quot;?
              </div>
              <div className="text-xs opacity-90">
                Jika paket sudah dipakai pada pencatatan penjualan, nonaktifkan
                saja agar histori laporan tetap aman.
              </div>
            </div>
          )
        }
      />
    </div>
  );
}

function CashierForm({
  role,
  myOutletId,
  outlets,
  defaultOutletId,
  cashier,
  onDone,
  onCancel,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  defaultOutletId: string;
  cashier: BundlingCashier | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const [pending, start] = useTransition();
  const [outletId, setOutletId] = useState(defaultOutletId);
  const [name, setName] = useState(cashier?.name ?? "");
  const [isActive, setIsActive] = useState(cashier ? cashier.is_active : true);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (cashier) {
      fd.set("is_active", isActive ? "true" : "false");
    }
    start(async () => {
      const res = cashier
        ? await updateBundlingCashier(cashier.id, fd)
        : await createBundlingCashier(fd);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        cashier ? "Data kasir diperbarui" : "Kasir bundling ditambahkan",
        "success",
      );
      onDone();
    });
  }

  const outletLabel =
    outlets.find((o) => o.id === (outletId || myOutletId))?.name ?? "";

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {role === "super_admin" ? (
        <div className="min-w-0">
          <label className="label mb-1 block" htmlFor={`${formId}-outlet`}>
            Outlet
          </label>
          <select
            id={`${formId}-outlet`}
            name="outlet_id"
            className="input"
            value={outletId}
            onChange={(e) => setOutletId(e.target.value)}
            required
          >
            <option value="">-- pilih outlet --</option>
            {outlets.map((outlet) => (
              <option key={outlet.id} value={outlet.id}>
                {outlet.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="text-xs" style={{ color: "var(--muted)" }}>
          Outlet: <strong style={{ color: "var(--fg)" }}>{outletLabel}</strong>
        </div>
      )}

      <div>
        <label className="label mb-1 block" htmlFor={`${formId}-name`}>
          Nama Kasir
        </label>
        <input
          id={`${formId}-name`}
          name="name"
          type="text"
          minLength={2}
          maxLength={80}
          className="input"
          placeholder="Contoh: Rina, Bagus"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>

      {cashier && (
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          <span>Kasir aktif (muncul di pilihan input penjualan bundling)</span>
        </label>
      )}

      <div
        className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
        style={{ borderColor: "var(--border)" }}
      >
        <button
          type="button"
          className="btn-outline"
          onClick={onCancel}
          disabled={pending}
        >
          Batal
        </button>
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Menyimpan..." : "Simpan"}
        </button>
      </div>
    </form>
  );
}

function PackageForm({
  pkg,
  onDone,
  onCancel,
}: {
  pkg: BundlingPackage | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const [pending, start] = useTransition();
  const [name, setName] = useState(pkg?.name ?? "");
  const [discountInput, setDiscountInput] = useState(() =>
    pkg ? formatNumberInput(Math.round(Number(pkg.discount_amount))) : "",
  );
  const [description, setDescription] = useState(pkg?.description ?? "");
  const [sortOrder, setSortOrder] = useState(pkg ? String(pkg.sort_order) : "0");
  const [isActive, setIsActive] = useState(pkg ? pkg.is_active : true);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (pkg) {
      fd.set("is_active", isActive ? "true" : "false");
    }
    start(async () => {
      const res = pkg
        ? await updateBundlingPackage(pkg.id, fd)
        : await createBundlingPackage(fd);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        pkg ? "Paket bundling diperbarui" : "Paket bundling ditambahkan",
        "success",
      );
      onDone();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div>
        <label className="label mb-1 block" htmlFor={`${formId}-name`}>
          Nama Paket Bundling
        </label>
        <input
          id={`${formId}-name`}
          name="name"
          type="text"
          minLength={2}
          maxLength={120}
          className="input"
          placeholder="Contoh: Abon Gulung Isi 8 / Roti Durian Sobek + Bolu Susu"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>

      <div>
        <label className="label mb-1 block" htmlFor={`${formId}-discount`}>
          Potongan per Paket (Rp)
        </label>
        <div
          className="flex h-10 w-full overflow-hidden rounded-xl border focus-within:border-brand focus-within:ring-2 focus-within:ring-red-100 dark:focus-within:ring-red-900/30"
          style={{
            backgroundColor: "var(--bg)",
            borderColor: "var(--border)",
            color: "var(--fg)",
          }}
        >
          <span
            className="flex items-center border-r px-3 text-sm font-medium shrink-0"
            style={{ borderColor: "var(--border)", color: "var(--muted)" }}
          >
            Rp
          </span>
          <input
            id={`${formId}-discount`}
            name="discount_amount"
            className="min-w-0 flex-1 bg-transparent px-3 py-2 text-base sm:text-sm tabular-nums outline-none"
            inputMode="numeric"
            placeholder="10.000"
            value={discountInput}
            onChange={(e) => setDiscountInput(formatNumberInput(e.target.value))}
            required
          />
        </div>
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          Perubahan potongan hanya berlaku untuk transaksi baru; riwayat lama
          tetap memakai potongan saat transaksi dicatat.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="label mb-1 block" htmlFor={`${formId}-desc`}>
            Keterangan (opsional)
          </label>
          <input
            id={`${formId}-desc`}
            name="description"
            type="text"
            maxLength={200}
            className="input"
            placeholder="Info singkat isi paket"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div>
          <label className="label mb-1 block" htmlFor={`${formId}-order`}>
            Urutan Tampil
          </label>
          <input
            id={`${formId}-order`}
            name="sort_order"
            type="number"
            min={0}
            max={9999}
            className="input tabular-nums"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
          />
        </div>
      </div>

      {pkg && (
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          <span>Paket aktif (muncul di pilihan input kasir)</span>
        </label>
      )}

      <div
        className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
        style={{ borderColor: "var(--border)" }}
      >
        <button
          type="button"
          className="btn-outline"
          onClick={onCancel}
          disabled={pending}
        >
          Batal
        </button>
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Menyimpan..." : "Simpan"}
        </button>
      </div>
    </form>
  );
}
