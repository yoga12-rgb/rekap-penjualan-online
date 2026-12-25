"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Gift, Pencil, Plus, Trash2, Users } from "lucide-react";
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
  formatNumberInput,
  type BundlingCashier,
  type BundlingPackage,
} from "./bundlingData";

type Option = { id: string; name: string };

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
  const filterId = useId();
  const [outletFilter, setOutletFilter] = useState(
    role === "super_admin" ? initialOutletFilter : "",
  );

  // Cashier state
  const [cashierModalOpen, setCashierModalOpen] = useState(false);
  const [editingCashier, setEditingCashier] = useState<BundlingCashier | null>(
    null,
  );
  const [deletingCashier, setDeletingCashier] =
    useState<BundlingCashier | null>(null);

  // Package state (admin only)
  const [packageModalOpen, setPackageModalOpen] = useState(false);
  const [editingPackage, setEditingPackage] = useState<BundlingPackage | null>(
    null,
  );
  const [deletingPackage, setDeletingPackage] =
    useState<BundlingPackage | null>(null);

  const [pending, startTransition] = useTransition();
  const [importPending, startImport] = useTransition();

  const visibleCashiers = useMemo(
    () =>
      cashiers.filter(
        (c) => !outletFilter || c.outlet_id === outletFilter,
      ),
    [cashiers, outletFilter],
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
      {role === "super_admin" && (
        <div className="card p-3 sm:p-4 flex flex-wrap items-end justify-between gap-3">
          <div className="w-full sm:w-72">
            <label className="label" htmlFor={filterId}>
              Filter Outlet (Daftar Kasir)
            </label>
            <select
              id={filterId}
              className="input"
              value={outletFilter}
              onChange={(e) => setOutletFilter(e.target.value)}
            >
              <option value="">Semua outlet</option>
              {outlets.map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {outlet.name}
                </option>
              ))}
            </select>
          </div>
          <div className="text-xs" style={{ color: "var(--muted)" }}>
            Paket promo bundling beserta nominal potongannya dikelola secara
            dinamis oleh Super Admin.
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Panel Daftar Kasir Outlet */}
        <div className="card p-3 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <Users size={17} />
                Daftar Kasir Bundling ({visibleCashiers.length})
              </h2>
              <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                Daftar nama kasir per outlet untuk pencatatan penjualan paket
                bundling.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-outline h-9 px-2.5 text-xs"
                onClick={handleImportCashiers}
                disabled={importPending || (role === "kasir" && !myOutletId)}
                title="Ambil nama dari Tim Konten atau Akun Kasir"
              >
                <Download size={14} />
                {importPending ? "Mengimpor..." : "Import Tim / Akun Kasir"}
              </button>
              <button
                type="button"
                className="btn-primary h-9 px-3 text-xs sm:text-sm"
                onClick={openCreateCashier}
                disabled={role === "kasir" && !myOutletId}
              >
                <Plus size={15} />
                Tambah Kasir
              </button>
            </div>
          </div>

          {visibleCashiers.length === 0 ? (
            <EmptyState
              title="Belum ada daftar kasir"
              description="Tambahkan nama kasir atau klik Import Tim / Akun Kasir."
              action={
                <button
                  type="button"
                  className="btn-primary"
                  onClick={openCreateCashier}
                  disabled={role === "kasir" && !myOutletId}
                >
                  <Plus size={15} />
                  Tambah Kasir
                </button>
              }
            />
          ) : (
            <div className="space-y-2">
              {visibleCashiers.map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border p-3 flex items-start justify-between gap-2"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm">{c.name}</span>
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                          c.is_active
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200"
                            : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
                        )}
                      >
                        {c.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {role === "super_admin" && c.outlets?.name && (
                        <span className="badge text-[11px]">
                          {c.outlets.name}
                        </span>
                      )}
                      {c.profile_id && (
                        <span className="badge text-[11px]">
                          Terhubung Akun Login
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      className="btn-outline h-8 px-2 text-xs"
                      onClick={() => handleToggleCashier(c)}
                      disabled={pending}
                    >
                      {c.is_active ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost p-2"
                      aria-label={`Edit ${c.name}`}
                      onClick={() => openEditCashier(c)}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost p-2 text-red-600 dark:text-red-400"
                      aria-label={`Hapus ${c.name}`}
                      onClick={() => setDeletingCashier(c)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Panel Master Paket Bundling */}
        <div className="card p-3 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <Gift size={17} />
                Master Paket Bundling ({packages.length})
              </h2>
              <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                {role === "super_admin"
                  ? "Tambah, ubah nominal potongan, atau nonaktifkan paket promo kapan saja."
                  : "Daftar paket promo bundling aktif beserta nominal potongannya."}
              </p>
            </div>
            {role === "super_admin" && (
              <button
                type="button"
                className="btn-primary h-9 px-3 text-xs sm:text-sm"
                onClick={openCreatePackage}
              >
                <Plus size={15} />
                Tambah Paket
              </button>
            )}
          </div>

          {packages.length === 0 ? (
            <EmptyState
              title="Belum ada paket bundling"
              description={
                role === "super_admin"
                  ? "Tambahkan paket bundling pertama beserta nominal potongannya."
                  : "Hubungi Super Admin untuk menambahkan paket promo."
              }
              action={
                role === "super_admin" ? (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={openCreatePackage}
                  >
                    <Plus size={15} />
                    Tambah Paket Bundling
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-2">
              {packages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="rounded-lg border p-3 flex items-start justify-between gap-2"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm leading-snug">
                        {pkg.name}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                          pkg.is_active
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200"
                            : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
                        )}
                      >
                        {pkg.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>
                    {pkg.description && (
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        {pkg.description}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center rounded-full border border-red-200 bg-red-100 px-2 py-0.5 font-bold text-red-800 dark:border-red-900/50 dark:bg-red-900/40 dark:text-red-200">
                        Potongan: {formatIDR(Number(pkg.discount_amount))}
                      </span>
                      <span style={{ color: "var(--muted)" }}>
                        Urutan: {pkg.sort_order}
                      </span>
                    </div>
                  </div>
                  {role === "super_admin" && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        className="btn-outline h-8 px-2 text-xs"
                        onClick={() => handleTogglePackage(pkg)}
                        disabled={pending}
                      >
                        {pkg.is_active ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost p-2"
                        aria-label={`Edit paket ${pkg.name}`}
                        onClick={() => openEditPackage(pkg)}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost p-2 text-red-600 dark:text-red-400"
                        aria-label={`Hapus paket ${pkg.name}`}
                        onClick={() => setDeletingPackage(pkg)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal Tambah/Edit Kasir */}
      <Modal
        open={cashierModalOpen}
        onClose={() => setCashierModalOpen(false)}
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

      {/* Modal Tambah/Edit Paket Bundling */}
      <Modal
        open={packageModalOpen}
        onClose={() => setPackageModalOpen(false)}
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

      {/* Konfirmasi Hapus Kasir */}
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

      {/* Konfirmasi Hapus Paket */}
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
        <div>
          <label className="label" htmlFor={`${formId}-outlet`}>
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
        <label className="label" htmlFor={`${formId}-name`}>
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

      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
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
        <label className="label" htmlFor={`${formId}-name`}>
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
        <label className="label" htmlFor={`${formId}-discount`}>
          Potongan per Paket (Rp)
        </label>
        <div
          className="flex h-10 w-full overflow-hidden rounded-md border focus-within:border-brand focus-within:ring-2 focus-within:ring-red-100 dark:focus-within:ring-red-900/30"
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
          <label className="label" htmlFor={`${formId}-desc`}>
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
          <label className="label" htmlFor={`${formId}-order`}>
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

      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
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
