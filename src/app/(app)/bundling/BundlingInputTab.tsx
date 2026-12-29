"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FilterBar, type ActiveFilterChip } from "@/components/ui/FilterBar";
import { Modal } from "@/components/ui/Modal";
import {
  STANDARD_DATE_PRESETS,
  isDateRangeInvalid,
} from "@/lib/filterPresets";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay, isoToWIBLocalInput } from "@/lib/date";
import { cn, formatIDR } from "@/lib/utils";
import {
  createBundlingSale,
  deleteBundlingSale,
  updateBundlingSale,
} from "./actions";
import {
  calculateBundlingDiscount,
  hasActiveBundlingFilter,
  type BundlingCashier,
  type BundlingDatePreset,
  type BundlingFilter,
  type BundlingPackage,
  type BundlingSale,
} from "./bundlingData";

type Option = { id: string; name: string };
const INITIAL_VISIBLE_SALES = 50;

export function BundlingInputTab({
  role,
  myOutletId,
  outlets,
  packages,
  cashiers,
  sales,
  loadError,
  filter,
  draftFilter,
  filterPending,
  onDraftChange,
  onApplyFilter,
  onApplyPatch,
  onResetFilter,
  onSelectPreset,
  isPresetActive,
  onReload,
  onGoToManage,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  packages: BundlingPackage[];
  cashiers: BundlingCashier[];
  sales: BundlingSale[];
  loadError: string | null;
  filter: BundlingFilter;
  draftFilter: BundlingFilter;
  filterPending: boolean;
  onDraftChange: (key: "from" | "to" | "outlet" | "pkg", value: string) => void;
  onApplyFilter: () => void;
  onApplyPatch: (patch: Partial<BundlingFilter>) => void;
  onResetFilter: () => void;
  onSelectPreset: (preset: BundlingDatePreset) => void;
  isPresetActive: (preset: BundlingDatePreset) => boolean;
  onReload: () => void;
  onGoToManage: () => void;
}) {
  const router = useRouter();
  const baseId = useId();
  const [submitPending, startSubmit] = useTransition();
  const [editPending, startEdit] = useTransition();
  const [deletePending, startDelete] = useTransition();

  // Form input cepat
  const [formOutletId, setFormOutletId] = useState<string>(() =>
    role === "kasir"
      ? myOutletId ?? ""
      : filter.outlet || outlets[0]?.id || "",
  );
  const [cashierId, setCashierId] = useState<string>("");
  const [packageId, setPackageId] = useState<string>("");
  const [qty, setQty] = useState<number>(1);
  const [soldAt, setSoldAt] = useState<string>("");
  const [note, setNote] = useState<string>("");

  // Filter riwayat client-side
  const [cashierFilter, setCashierFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_SALES);

  // Edit & hapus
  const [editingSale, setEditingSale] = useState<BundlingSale | null>(null);
  const [editDirty, setEditDirty] = useState(false);
  const [confirmDiscardEdit, setConfirmDiscardEdit] = useState(false);
  const [deletingSale, setDeletingSale] = useState<BundlingSale | null>(null);

  useEffect(() => {
    setSoldAt(isoToWIBLocalInput(new Date().toISOString()));
  }, []);

  useEffect(() => {
    if (role === "kasir") {
      setFormOutletId(myOutletId ?? "");
    } else if (filter.outlet) {
      setFormOutletId(filter.outlet);
    }
  }, [filter.outlet, myOutletId, role]);

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_SALES);
  }, [
    filter.from,
    filter.to,
    filter.outlet,
    filter.pkg,
    cashierFilter,
    searchQuery,
  ]);

  const activePackages = useMemo(
    () => packages.filter((pkg) => pkg.is_active),
    [packages],
  );

  const activeFormCashiers = useMemo(
    () =>
      cashiers.filter(
        (c) => c.is_active && (!formOutletId || c.outlet_id === formOutletId),
      ),
    [cashiers, formOutletId],
  );

  useEffect(() => {
    if (cashierId && !activeFormCashiers.some((c) => c.id === cashierId)) {
      setCashierId("");
    } else if (!cashierId && activeFormCashiers.length === 1) {
      setCashierId(activeFormCashiers[0].id);
    }
  }, [activeFormCashiers, cashierId]);

  const selectedPackage = useMemo(
    () => activePackages.find((pkg) => pkg.id === packageId) ?? null,
    [activePackages, packageId],
  );

  const previewDiscount = selectedPackage
    ? calculateBundlingDiscount(qty, Number(selectedPackage.discount_amount))
    : 0;

  const filterCashierOptions = useMemo(
    () =>
      cashiers.filter(
        (c) => !draftFilter.outlet || c.outlet_id === draftFilter.outlet,
      ),
    [cashiers, draftFilter.outlet],
  );

  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sales.filter((sale) => {
      if (cashierFilter && sale.cashier_id !== cashierFilter) return false;
      if (q) {
        const hay = [
          sale.bundling_packages?.name ?? "",
          sale.bundling_cashiers?.name ?? "",
          sale.outlets?.name ?? "",
          sale.note ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sales, cashierFilter, searchQuery]);

  const visibleSales = useMemo(
    () => filteredSales.slice(0, visibleCount),
    [filteredSales, visibleCount],
  );

  const myOutletName =
    outlets.find((o) => o.id === myOutletId)?.name ?? "Outlet Kasir";

  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet ||
    draftFilter.pkg !== filter.pkg;
  const showReset = hasActiveBundlingFilter(filter) || hasDraftChanges;

  function handleCreateSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!packageId) {
      toast("Pilih paket bundling terlebih dahulu", "error");
      return;
    }
    const fd = new FormData(e.currentTarget);
    startSubmit(async () => {
      const res = await createBundlingSale(fd);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Penjualan promo bundling tersimpan", "success");
      setPackageId("");
      setQty(1);
      setNote("");
      setSoldAt(isoToWIBLocalInput(new Date().toISOString()));
      router.refresh();
    });
  }

  function handleEditSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingSale) return;
    const fd = new FormData(e.currentTarget);
    startEdit(async () => {
      const res = await updateBundlingSale(editingSale.id, fd);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Catatan penjualan bundling diperbarui", "success");
      setEditingSale(null);
      router.refresh();
    });
  }

  function handleConfirmDelete() {
    if (!deletingSale) return;
    startDelete(async () => {
      const res = await deleteBundlingSale(deletingSale.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Catatan penjualan bundling dihapus", "success");
      setDeletingSale(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* Form Input Cepat */}
      <form
        onSubmit={handleCreateSubmit}
        className="card p-3 sm:p-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Plus size={17} />
              Catat Penjualan Promo Bundling
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
              Pilih nama kasir, ketuk paket bundling yang terjual, lalu atur
              jumlah paket (Qty).
            </p>
          </div>
          {role === "kasir" && (
            <span className="badge font-semibold">{myOutletName}</span>
          )}
        </div>

        {role === "kasir" && !myOutletId && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
            Akun kasir Anda belum terhubung ke outlet mana pun. Hubungi Super
            Admin untuk mengatur outlet.
          </div>
        )}

        {Boolean(formOutletId) && activeFormCashiers.length === 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs sm:text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>
                Outlet ini belum memiliki daftar nama kasir aktif untuk
                pencatatan bundling.
              </span>
            </div>
            <button
              type="button"
              className="btn-outline h-8 px-2.5 text-xs"
              onClick={onGoToManage}
            >
              Atur Daftar Kasir
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {role === "super_admin" && (
            <div>
              <label className="label" htmlFor={`${baseId}-outlet`}>
                Outlet
              </label>
              <select
                id={`${baseId}-outlet`}
                name="outlet_id"
                className="input"
                value={formOutletId}
                onChange={(e) => setFormOutletId(e.target.value)}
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
          )}

          <div>
            <label className="label" htmlFor={`${baseId}-cashier`}>
              Nama Kasir
            </label>
            <select
              id={`${baseId}-cashier`}
              name="cashier_id"
              className="input"
              value={cashierId}
              onChange={(e) => setCashierId(e.target.value)}
              disabled={!formOutletId || activeFormCashiers.length === 0}
              required
            >
              <option value="">-- pilih nama kasir --</option>
              {activeFormCashiers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2">
              <label className="label" htmlFor={`${baseId}-sold-at`}>
                Tanggal &amp; Jam (WIB)
              </label>
              <button
                type="button"
                className="text-xs font-medium text-red-700 hover:underline dark:text-red-400"
                onClick={() =>
                  setSoldAt(isoToWIBLocalInput(new Date().toISOString()))
                }
              >
                Sekarang
              </button>
            </div>
            <input
              id={`${baseId}-sold-at`}
              name="sold_at"
              type="datetime-local"
              className="input"
              value={soldAt}
              onChange={(e) => setSoldAt(e.target.value)}
              required
            />
          </div>
        </div>

        {/* Pilihan Paket Bundling */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="label">Pilih Paket Bundling</span>
            {role === "super_admin" && (
              <button
                type="button"
                className="text-xs font-medium text-red-700 hover:underline dark:text-red-400"
                onClick={onGoToManage}
              >
                Kelola Daftar Paket &rarr;
              </button>
            )}
          </div>
          <input type="hidden" name="package_id" value={packageId} />

          {activePackages.length === 0 ? (
            <EmptyState
              embedded
              title="Belum ada paket bundling aktif"
              description={
                role === "super_admin"
                  ? "Tambahkan paket bundling di tab Kelola agar kasir dapat mulai mencatat."
                  : "Hubungi Super Admin untuk mengaktifkan paket bundling."
              }
              action={
                role === "super_admin" ? (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={onGoToManage}
                  >
                    Tambah Paket Bundling
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
              role="radiogroup"
              aria-label="Pilih Paket Bundling"
            >
              {activePackages.map((pkg) => {
                const selected = pkg.id === packageId;
                return (
                  <button
                    key={pkg.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setPackageId(pkg.id)}
                    className={cn(
                      "rounded-xl border p-3 text-left transition flex items-start justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                      selected
                        ? "border-brand bg-red-50/75 ring-2 ring-red-200 dark:border-red-500 dark:bg-red-950/30 dark:ring-red-900/40"
                        : "border-transparent bg-slate-50/90 hover:bg-slate-100 dark:bg-slate-800/45 dark:hover:bg-slate-800/80",
                    )}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="font-semibold text-sm leading-snug">
                        {pkg.name}
                      </div>
                      {pkg.description && (
                        <div
                          className="text-xs line-clamp-2"
                          style={{ color: "var(--muted)" }}
                        >
                          {pkg.description}
                        </div>
                      )}
                      <div>
                        <span className="inline-flex items-center rounded-full border border-red-200 bg-red-100 px-2 py-0.5 text-xs font-bold text-red-800 dark:border-red-900/50 dark:bg-red-900/40 dark:text-red-200">
                          Potongan {formatIDR(Number(pkg.discount_amount))}
                          /paket
                        </span>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                        selected
                          ? "border-red-700 bg-red-700 text-white dark:border-red-500 dark:bg-red-600"
                          : "border-slate-300 dark:border-slate-600",
                      )}
                      aria-hidden
                    >
                      {selected && <Check size={12} />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Qty + Catatan + Live Preview */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 items-end">
          <div>
            <label className="label" htmlFor={`${baseId}-qty`}>
              Jumlah Paket (Qty)
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn-outline h-10 w-10 p-0 shrink-0"
                aria-label="Kurangi jumlah"
                onClick={() => setQty((prev) => Math.max(1, prev - 1))}
              >
                <Minus size={15} />
              </button>
              <input
                id={`${baseId}-qty`}
                name="qty"
                type="number"
                min={1}
                max={999}
                className="input text-center font-bold tabular-nums"
                value={qty}
                onChange={(e) => {
                  const val = Math.trunc(Number(e.target.value));
                  setQty(Number.isFinite(val) && val >= 1 ? Math.min(999, val) : 1);
                }}
                required
              />
              <button
                type="button"
                className="btn-outline h-10 w-10 p-0 shrink-0"
                aria-label="Tambah jumlah"
                onClick={() => setQty((prev) => Math.min(999, prev + 1))}
              >
                <Plus size={15} />
              </button>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="label" htmlFor={`${baseId}-note`}>
              Catatan (opsional)
            </label>
            <input
              id={`${baseId}-note`}
              name="note"
              type="text"
              maxLength={300}
              className="input"
              placeholder="Catatan singkat jika perlu"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>

        <div className="rounded-xl bg-slate-50/90 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 dark:bg-slate-800/45">
          <div className="text-xs sm:text-sm">
            {selectedPackage ? (
              <span>
                <strong>{qty} paket</strong> &times;{" "}
                {formatIDR(Number(selectedPackage.discount_amount))} ={" "}
                <strong className="text-red-700 dark:text-red-400">
                  Total Potongan {formatIDR(previewDiscount)}
                </strong>
              </span>
            ) : (
              <span style={{ color: "var(--muted)" }}>
                Pilih salah satu paket di atas untuk melihat total potongan.
              </span>
            )}
          </div>

          <button
            type="submit"
            className="btn-primary w-full sm:w-auto"
            disabled={
              submitPending ||
              !formOutletId ||
              !cashierId ||
              !packageId ||
              activeFormCashiers.length === 0 ||
              activePackages.length === 0
            }
          >
            {submitPending ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                Menyimpan...
              </>
            ) : (
              "Simpan Penjualan Bundling"
            )}
          </button>
        </div>
      </form>

      {/* Filter Periode & Riwayat */}
      <FilterBar
        title="Filter Riwayat Bundling"
        from={filter.from}
        to={filter.to}
        presets={STANDARD_DATE_PRESETS}
        isPresetActive={isPresetActive}
        onSelectPreset={onSelectPreset}
        activeChips={[
          ...(role === "super_admin" && filter.outlet
            ? [
                {
                  key: "outlet",
                  label: "Outlet",
                  value:
                    outlets.find((o) => o.id === filter.outlet)?.name ??
                    "Terpilih",
                  onRemove: () => onApplyPatch({ outlet: "" }),
                },
              ]
            : []),
          ...(filter.pkg
            ? [
                {
                  key: "pkg",
                  label: "Paket",
                  value:
                    packages.find((p) => p.id === filter.pkg)?.name ??
                    "Terpilih",
                  onRemove: () => onApplyPatch({ pkg: "" }),
                },
              ]
            : []),
          ...(cashierFilter
            ? [
                {
                  key: "cashier",
                  label: "Kasir",
                  value:
                    filterCashierOptions.find((c) => c.id === cashierFilter)
                      ?.name ?? "Terpilih",
                  onRemove: () => setCashierFilter(""),
                },
              ]
            : []),
          ...(searchQuery.trim()
            ? [
                {
                  key: "search",
                  label: "Cari",
                  value: searchQuery.trim(),
                  onRemove: () => setSearchQuery(""),
                },
              ]
            : []),
        ] satisfies ActiveFilterChip[]}
        hasDraftChanges={hasDraftChanges}
        showReset={showReset}
        loading={filterPending}
        applyDisabled={isDateRangeInvalid(draftFilter.from, draftFilter.to)}
        onApply={onApplyFilter}
        onReset={onResetFilter}
        secondarySection={{
          label: "Saringan cepat (langsung berlaku)",
          children: (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor={`${baseId}-filter-cashier`}>
                  Kasir
                </label>
                <select
                  id={`${baseId}-filter-cashier`}
                  className="input"
                  value={cashierFilter}
                  onChange={(e) => setCashierFilter(e.target.value)}
                >
                  <option value="">Semua kasir</option>
                  {filterCashierOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor={`${baseId}-search`}>
                  Cari Paket / Catatan
                </label>
                <div className="relative">
                  <Search
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: "var(--muted)" }}
                  />
                  <input
                    id={`${baseId}-search`}
                    type="search"
                    className="input pl-9"
                    placeholder="Cari paket, kasir, catatan..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>
            </div>
          ),
        }}
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <DateRangePicker
            from={draftFilter.from}
            to={draftFilter.to}
            onFromChange={(val) => onDraftChange("from", val)}
            onToChange={(val) => onDraftChange("to", val)}
          />
          {role === "super_admin" && (
            <div>
              <label className="label" htmlFor={`${baseId}-filter-outlet`}>
                Outlet
              </label>
              <select
                id={`${baseId}-filter-outlet`}
                className="input"
                value={draftFilter.outlet}
                onChange={(e) => onDraftChange("outlet", e.target.value)}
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
          <div>
            <label className="label" htmlFor={`${baseId}-filter-pkg`}>
              Paket Bundling
            </label>
            <select
              id={`${baseId}-filter-pkg`}
              className="input"
              value={draftFilter.pkg}
              onChange={(e) => onDraftChange("pkg", e.target.value)}
            >
              <option value="">Semua paket</option>
              {packages.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </FilterBar>

      {loadError && (
        <ErrorState
          title="Riwayat penjualan bundling gagal dimuat"
          message={loadError}
          onRetry={onReload}
          retryText="Muat ulang"
        />
      )}

      {!loadError && (
        <div className="card p-3 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold">Riwayat Penjualan Bundling</h2>
            <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
              Menampilkan {visibleSales.length} dari {filteredSales.length}{" "}
              catatan
            </span>
          </div>

          {filteredSales.length === 0 ? (
            <EmptyState
              embedded
              title="Belum ada riwayat penjualan bundling"
              description="Catat penjualan promo bundling di atas atau ubah rentang filter."
            />
          ) : (
            <>
              {/* Mobile cards */}
              <div className="space-y-2.5 sm:hidden">
                {visibleSales.map((sale) => (
                  <div
                    key={sale.id}
                    className="rounded-xl bg-slate-50/90 p-3 space-y-2 dark:bg-slate-800/45"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-xs" style={{ color: "var(--muted)" }}>
                          {isoToWIBDisplay(sale.sold_at)}
                        </div>
                        <div className="font-bold text-sm leading-snug">
                          {sale.bundling_packages?.name ?? "-"}
                        </div>
                        <div className="text-xs flex flex-wrap items-center gap-1.5">
                          <span className="badge">
                            Kasir: {sale.bundling_cashiers?.name ?? "-"}
                          </span>
                          {role === "super_admin" && sale.outlets?.name && (
                            <span className="badge">{sale.outlets.name}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          className="btn-ghost p-2"
                          aria-label="Edit penjualan bundling"
                          onClick={() => {
                            setEditDirty(false);
                            setEditingSale(sale);
                          }}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-ghost p-2 text-red-600 dark:text-red-400"
                          aria-label="Hapus penjualan bundling"
                          onClick={() => setDeletingSale(sale)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span>
                        <strong>{sale.qty} paket</strong> &times;{" "}
                        {formatIDR(Number(sale.discount_per_package))}
                      </span>
                      <span className="font-bold text-red-700 dark:text-red-400">
                        Potongan: {formatIDR(Number(sale.total_discount))}
                      </span>
                    </div>

                    {sale.note && (
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        Catatan: {sale.note}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Waktu</th>
                      {role === "super_admin" && <th>Outlet</th>}
                      <th>Kasir</th>
                      <th>Paket Bundling</th>
                      <th className="text-right">Qty</th>
                      <th className="text-right">Potongan/Paket</th>
                      <th className="text-right">Total Potongan</th>
                      <th>Catatan</th>
                      <th className="w-24 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleSales.map((sale) => (
                      <tr key={sale.id}>
                        <td className="whitespace-nowrap">
                          {isoToWIBDisplay(sale.sold_at)}
                        </td>
                        {role === "super_admin" && (
                          <td>{sale.outlets?.name ?? "-"}</td>
                        )}
                        <td className="font-medium">
                          {sale.bundling_cashiers?.name ?? "-"}
                        </td>
                        <td className="font-semibold">
                          {sale.bundling_packages?.name ?? "-"}
                        </td>
                        <td className="text-right font-bold tabular-nums">
                          {sale.qty.toLocaleString("id-ID")}
                        </td>
                        <td className="text-right text-xs tabular-nums whitespace-nowrap">
                          {formatIDR(Number(sale.discount_per_package))}
                        </td>
                        <td className="text-right font-bold text-red-700 dark:text-red-400 tabular-nums whitespace-nowrap">
                          {formatIDR(Number(sale.total_discount))}
                        </td>
                        <td className="text-xs" style={{ color: "var(--muted)" }}>
                          {sale.note || "-"}
                        </td>
                        <td className="text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              className="btn-ghost px-2 py-1"
                              title="Edit catatan"
                              aria-label="Edit penjualan bundling"
                              onClick={() => {
                                setEditDirty(false);
                                setEditingSale(sale);
                              }}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn-ghost px-2 py-1 text-red-600 dark:text-red-400"
                              title="Hapus catatan"
                              aria-label="Hapus penjualan bundling"
                              onClick={() => setDeletingSale(sale)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {filteredSales.length > visibleSales.length && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    className="btn-outline text-xs sm:text-sm"
                    onClick={() =>
                      setVisibleCount((prev) => prev + INITIAL_VISIBLE_SALES)
                    }
                  >
                    Muat{" "}
                    {Math.min(50, filteredSales.length - visibleSales.length)}{" "}
                    catatan lagi
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Modal Edit Penjualan Bundling */}
      <Modal
        open={Boolean(editingSale)}
        onClose={() => {
          if (editPending) return;
          if (editDirty) {
            setConfirmDiscardEdit(true);
            return;
          }
          setEditingSale(null);
        }}
        title="Edit Penjualan Bundling"
        size="lg"
      >
        {editingSale && (
          <EditSaleForm
            key={editingSale.id}
            role={role}
            sale={editingSale}
            outlets={outlets}
            packages={packages}
            cashiers={cashiers}
            busy={editPending}
            onDirtyChange={setEditDirty}
            onSubmit={handleEditSubmit}
            onCancel={() => {
              if (editDirty) {
                setConfirmDiscardEdit(true);
                return;
              }
              setEditingSale(null);
            }}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={confirmDiscardEdit}
        title="Buang perubahan?"
        message="Perubahan pada data penjualan bundling ini belum disimpan."
        confirmText="Ya, buang"
        cancelText="Kembali edit"
        danger
        onClose={() => setConfirmDiscardEdit(false)}
        onConfirm={() => {
          setConfirmDiscardEdit(false);
          setEditDirty(false);
          setEditingSale(null);
        }}
      />

      {/* Konfirmasi Hapus Penjualan */}
      <ConfirmDialog
        open={Boolean(deletingSale)}
        onClose={() => setDeletingSale(null)}
        onConfirm={handleConfirmDelete}
        title="Hapus Penjualan Bundling"
        busy={deletePending}
        message={
          deletingSale && (
            <div className="space-y-1">
              <div className="font-semibold">
                Hapus catatan {deletingSale.qty} paket{" "}
                {deletingSale.bundling_packages?.name ?? "-"} (
                {deletingSale.bundling_cashiers?.name ?? "-"})?
              </div>
              <div className="text-xs opacity-90">
                Total potongan{" "}
                {formatIDR(Number(deletingSale.total_discount || 0))} akan
                dihapus dari laporan.
              </div>
            </div>
          )
        }
      />
    </div>
  );
}

function EditSaleForm({
  role,
  sale,
  outlets,
  packages,
  cashiers,
  busy,
  onDirtyChange,
  onSubmit,
  onCancel,
}: {
  role: "super_admin" | "kasir";
  sale: BundlingSale;
  outlets: Option[];
  packages: BundlingPackage[];
  cashiers: BundlingCashier[];
  busy: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const editId = useId();
  const initialSoldAt = useMemo(
    () => isoToWIBLocalInput(sale.sold_at),
    [sale.sold_at],
  );
  const [outletId, setOutletId] = useState(sale.outlet_id);
  const [cashierId, setCashierId] = useState(sale.cashier_id);
  const [packageId, setPackageId] = useState(sale.package_id);
  const [qty, setQty] = useState(sale.qty);
  const [soldAt, setSoldAt] = useState(initialSoldAt);
  const [note, setNote] = useState(sale.note ?? "");

  const isDirty =
    outletId !== sale.outlet_id ||
    cashierId !== sale.cashier_id ||
    packageId !== sale.package_id ||
    qty !== sale.qty ||
    soldAt !== initialSoldAt ||
    note !== (sale.note ?? "");

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const availableCashiers = useMemo(
    () =>
      cashiers.filter(
        (c) =>
          c.outlet_id === outletId &&
          (c.is_active || c.id === sale.cashier_id),
      ),
    [cashiers, outletId, sale.cashier_id],
  );

  const availablePackages = useMemo(
    () =>
      packages.filter((p) => p.is_active || p.id === sale.package_id),
    [packages, sale.package_id],
  );

  const selectedPackage = availablePackages.find((p) => p.id === packageId);
  const unitDiscount =
    packageId === sale.package_id
      ? Number(sale.discount_per_package)
      : Number(selectedPackage?.discount_amount ?? 0);

  function handleOutletChange(nextOutletId: string) {
    setOutletId(nextOutletId);
    const nextCashier = cashiers.find(
      (c) => c.outlet_id === nextOutletId && c.is_active,
    );
    setCashierId(nextCashier?.id ?? "");
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      {role === "super_admin" && (
        <div>
          <label className="label" htmlFor={`${editId}-outlet`}>
            Outlet
          </label>
          <select
            id={`${editId}-outlet`}
            name="outlet_id"
            className="input"
            value={outletId}
            onChange={(e) => handleOutletChange(e.target.value)}
            required
          >
            {outlets.map((outlet) => (
              <option key={outlet.id} value={outlet.id}>
                {outlet.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${editId}-cashier`}>
            Nama Kasir
          </label>
          <select
            id={`${editId}-cashier`}
            name="cashier_id"
            className="input"
            value={cashierId}
            onChange={(e) => setCashierId(e.target.value)}
            required
          >
            <option value="">-- pilih kasir --</option>
            {availableCashiers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {!c.is_active ? " (Nonaktif)" : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label className="label" htmlFor={`${editId}-sold-at`}>
            Tanggal &amp; Jam (WIB)
          </label>
          <input
            id={`${editId}-sold-at`}
            name="sold_at"
            type="datetime-local"
            className="input"
            value={soldAt}
            onChange={(e) => setSoldAt(e.target.value)}
            required
          />
        </div>
      </div>

      <div>
        <label className="label" htmlFor={`${editId}-package`}>
          Paket Bundling
        </label>
        <select
          id={`${editId}-package`}
          name="package_id"
          className="input"
          value={packageId}
          onChange={(e) => setPackageId(e.target.value)}
          required
        >
          {availablePackages.map((pkg) => (
            <option key={pkg.id} value={pkg.id}>
              {pkg.name} ({formatIDR(Number(pkg.discount_amount))})
              {!pkg.is_active ? " - Nonaktif" : ""}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${editId}-qty`}>
            Jumlah Paket (Qty)
          </label>
          <input
            id={`${editId}-qty`}
            name="qty"
            type="number"
            min={1}
            max={999}
            className="input tabular-nums"
            value={qty}
            onChange={(e) => {
              const val = Math.trunc(Number(e.target.value));
              setQty(Number.isFinite(val) && val >= 1 ? Math.min(999, val) : 1);
            }}
            required
          />
        </div>

        <div>
          <div className="label">Total Potongan</div>
          <div className="mt-2 font-bold text-red-700 dark:text-red-400">
            {formatIDR(calculateBundlingDiscount(qty, unitDiscount))}
          </div>
        </div>
      </div>

      <div>
        <label className="label" htmlFor={`${editId}-note`}>
          Catatan (opsional)
        </label>
        <input
          id={`${editId}-note`}
          name="note"
          type="text"
          maxLength={300}
          className="input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <div
        className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
        style={{ borderColor: "var(--border)" }}
      >
        <button
          type="button"
          className="btn-outline"
          onClick={onCancel}
          disabled={busy}
        >
          Batal
        </button>
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? "Menyimpan..." : "Simpan Perubahan"}
        </button>
      </div>
    </form>
  );
}
