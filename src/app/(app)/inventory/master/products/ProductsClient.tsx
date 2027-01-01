"use client";

import { useMemo, useState, useTransition } from "react";
import { Link2, Pencil, Search, Trash2, X } from "lucide-react";
import { toast } from "@/components/Toast";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import type {
  CachedInvCategoryRow,
  CachedInvProductRow,
} from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import { formatShelfLifeLabel } from "../../inventoryData";
import {
  createInvProduct,
  deleteInvProduct,
  toggleInvProductActive,
  updateInvProduct,
} from "./actions";

type VariantOption = { id: string; name: string };

function ProductStatusDot({ active }: { active: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          active ? "bg-emerald-500" : "bg-slate-400 dark:bg-slate-500",
        )}
        aria-hidden="true"
      />
      {active ? "Aktif" : "Nonaktif"}
    </span>
  );
}

function ProductFormModal({
  open,
  editing,
  categories,
  variants,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  editing: CachedInvProductRow | null;
  categories: CachedInvCategoryRow[];
  variants: VariantOption[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (form: HTMLFormElement) => void;
}) {
  const [isPerishable, setIsPerishable] = useState(
    editing ? editing.is_perishable : true,
  );

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={editing ? "Edit Produk Stok" : "Tambah Produk Stok"}
      size="lg"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(e.currentTarget);
        }}
        className="space-y-3"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="inv-prod-sku" className="label mb-1 block">
              SKU
            </label>
            <input
              id="inv-prod-sku"
              name="sku"
              className="input uppercase tabular-nums"
              maxLength={40}
              defaultValue={editing?.sku ?? ""}
              placeholder="Mis. SO, BOX12"
              required
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="inv-prod-name" className="label mb-1 block">
              Nama Produk
            </label>
            <input
              id="inv-prod-name"
              name="name"
              className="input"
              maxLength={160}
              defaultValue={editing?.name ?? ""}
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="inv-prod-unit" className="label mb-1 block">
              Satuan
            </label>
            <input
              id="inv-prod-unit"
              name="unit"
              className="input"
              maxLength={30}
              defaultValue={editing?.unit ?? "box"}
              placeholder="box, toples, pcs"
              required
            />
          </div>
          <div>
            <label htmlFor="inv-prod-category" className="label mb-1 block">
              Kategori
            </label>
            <select
              id="inv-prod-category"
              name="category_id"
              className="input"
              defaultValue={editing?.category_id ?? ""}
            >
              <option value="">-- tanpa kategori --</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="inv-prod-variant" className="label mb-1 block">
              Link Varian Online (opsional)
            </label>
            <select
              id="inv-prod-variant"
              name="variant_id"
              className="input"
              defaultValue={editing?.variant_id ?? ""}
            >
              <option value="">-- tidak terhubung --</option>
              {variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label
            htmlFor="inv-prod-perishable"
            className="flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-slate-50/90 px-3 text-sm font-medium dark:bg-slate-800/45"
          >
            <input
              id="inv-prod-perishable"
              name="is_perishable"
              type="checkbox"
              value="true"
              checked={isPerishable}
              onChange={(e) => setIsPerishable(e.target.checked)}
              className="h-4 w-4 rounded accent-[#b91c1c]"
            />
            <span>Produk perishable (punya masa simpan/expired)</span>
          </label>
          <label
            htmlFor="inv-prod-active"
            className="flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-slate-50/90 px-3 text-sm font-medium dark:bg-slate-800/45"
          >
            <input
              id="inv-prod-active"
              name="is_active"
              type="checkbox"
              value="true"
              defaultChecked={editing?.is_active ?? true}
              className="h-4 w-4 rounded accent-[#b91c1c]"
            />
            <span>Produk aktif</span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="inv-prod-shelf" className="label mb-1 block">
              Masa Simpan (jam)
            </label>
            <input
              id="inv-prod-shelf"
              name="default_shelf_life_hours"
              type="number"
              min={1}
              className="input tabular-nums disabled:opacity-50"
              defaultValue={editing?.default_shelf_life_hours ?? ""}
              disabled={!isPerishable}
              required={isPerishable}
              placeholder={isPerishable ? "Mis. 72 (3 hari)" : "Non-perishable"}
            />
          </div>
          <div>
            <label htmlFor="inv-prod-warn" className="label mb-1 block">
              Peringatan Exp (jam)
            </label>
            <input
              id="inv-prod-warn"
              name="expiry_warning_hours"
              type="number"
              min={0}
              className="input tabular-nums disabled:opacity-50"
              defaultValue={editing?.expiry_warning_hours ?? 24}
              disabled={!isPerishable}
            />
          </div>
          <div>
            <label htmlFor="inv-prod-disc" className="label mb-1 block">
              Saran Diskon (%)
            </label>
            <input
              id="inv-prod-disc"
              name="expiry_discount_percent"
              type="number"
              min={0}
              max={100}
              step="0.5"
              className="input tabular-nums disabled:opacity-50"
              defaultValue={editing?.expiry_discount_percent ?? 0}
              disabled={!isPerishable}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="inv-prod-min" className="label mb-1 block">
              Stok Minimum (0 = nonaktif)
            </label>
            <input
              id="inv-prod-min"
              name="min_stock"
              type="number"
              min={0}
              className="input tabular-nums"
              defaultValue={editing?.min_stock ?? 0}
            />
          </div>
          <div>
            <label htmlFor="inv-prod-sort" className="label mb-1 block">
              Urutan Tampil
            </label>
            <input
              id="inv-prod-sort"
              name="sort_order"
              type="number"
              min={0}
              className="input tabular-nums"
              defaultValue={editing?.sort_order ?? 0}
            />
          </div>
        </div>

        <div
          className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
          style={{ borderColor: "var(--border)" }}
        >
          <button
            type="button"
            className="btn-outline"
            disabled={busy}
            onClick={onClose}
          >
            Batal
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ProductsClient({
  rows,
  categories,
  variants,
}: {
  rows: CachedInvProductRow[];
  categories: CachedInvCategoryRow[];
  variants: VariantOption[];
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CachedInvProductRow | null>(null);
  const [deleting, setDeleting] = useState<CachedInvProductRow | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "perishable" | "non">("all");
  const [query, setQuery] = useState("");
  const [pending, start] = useTransition();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (categoryFilter && r.category_id !== categoryFilter) return false;
      if (typeFilter === "perishable" && !r.is_perishable) return false;
      if (typeFilter === "non" && r.is_perishable) return false;
      if (!q) return true;
      return (
        r.sku.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        (r.category_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, categoryFilter, typeFilter, query]);

  function openCreate() {
    setEditing(null);
    setOpen(true);
  }
  function openEdit(r: CachedInvProductRow) {
    setEditing(r);
    setOpen(true);
  }

  function onSubmit(form: HTMLFormElement) {
    const fd = new FormData(form);
    if (!fd.has("is_perishable")) fd.set("is_perishable", "false");
    if (!fd.has("is_active")) fd.set("is_active", "false");
    start(async () => {
      const res = editing
        ? await updateInvProduct(editing.id, fd)
        : await createInvProduct(fd);
      if (res?.error) toast(res.error, "error");
      else {
        toast("Produk stok tersimpan", "success");
        setOpen(false);
      }
    });
  }

  function onToggle(r: CachedInvProductRow) {
    start(async () => {
      const res = await toggleInvProductActive(r.id, !r.is_active);
      if (res?.error) toast(res.error, "error");
      else
        toast(
          r.is_active ? "Produk dinonaktifkan" : "Produk diaktifkan",
          "success",
        );
    });
  }

  function onConfirmDelete() {
    if (!deleting) return;
    start(async () => {
      const res = await deleteInvProduct(deleting.id);
      setDeleting(null);
      if (res?.error) toast(res.error, "error");
      else toast("Produk dihapus", "success");
    });
  }

  const hasFilters = Boolean(categoryFilter || typeFilter !== "all" || query);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Produk Stok
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Kelola SKU inventori, masa simpan, stok minimum, kemasan box, dan
            link ke varian penjualan online.
          </p>
        </div>
        <button className="btn-primary" onClick={openCreate}>
          + Tambah Produk
        </button>
      </div>

      <div className="card p-3 sm:p-3.5">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="relative min-w-0">
            <label htmlFor="inv-prod-search" className="sr-only">
              Cari SKU atau nama produk
            </label>
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            <input
              id="inv-prod-search"
              type="search"
              className={cn("input h-10 sm:h-9 pl-9", query && "pr-9")}
              placeholder="Cari SKU atau nama produk..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-[var(--hover)] dark:text-slate-400"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>
          <select
            aria-label="Filter kategori"
            className="input h-10 sm:h-9"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">Semua Kategori</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <select
              aria-label="Filter tipe produk"
              className="input h-10 sm:h-9 flex-1"
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as "all" | "perishable" | "non")
              }
            >
              <option value="all">Semua Tipe</option>
              <option value="perishable">Perishable</option>
              <option value="non">Non-Perishable</option>
            </select>
            {hasFilters && (
              <button
                type="button"
                className="btn-ghost h-10 sm:h-9 px-2.5 text-xs shrink-0"
                onClick={() => {
                  setCategoryFilter("");
                  setTypeFilter("all");
                  setQuery("");
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {!filtered.length ? (
        <EmptyState
          title="Tidak ada produk ditemukan"
          description="Ubah filter pencarian atau tambahkan produk stok baru."
        />
      ) : (
        <>
          <div className="space-y-2.5 sm:hidden">
            {filtered.map((r) => (
              <div key={r.id} className="card space-y-2.5 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">
                      {r.name}
                    </div>
                    <div
                      className="text-xs tabular-nums"
                      style={{ color: "var(--muted)" }}
                    >
                      {r.sku} · {r.unit}
                      {r.category_name ? ` · ${r.category_name}` : ""}
                    </div>
                  </div>
                  <ProductStatusDot active={r.is_active} />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                  <span className="badge">
                    {r.is_perishable
                      ? `Exp ${formatShelfLifeLabel(r.default_shelf_life_hours)}`
                      : "Non-perishable"}
                  </span>
                  {r.min_stock > 0 && (
                    <span style={{ color: "var(--muted)" }}>
                      Min: {r.min_stock}
                    </span>
                  )}
                  {r.variant_name && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                      <Link2 size={12} aria-hidden="true" />
                      {r.variant_name}
                    </span>
                  )}
                </div>
                <div
                  className="flex items-center justify-between gap-2 border-t pt-2"
                  style={{ borderColor: "var(--border)" }}
                >
                  <button
                    type="button"
                    className="btn-outline h-8 px-2.5 text-xs"
                    disabled={pending}
                    onClick={() => onToggle(r)}
                  >
                    {r.is_active ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="btn-ghost h-9 w-9 p-0"
                      onClick={() => openEdit(r)}
                      aria-label={`Edit ${r.name}`}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost h-9 w-9 p-0 text-red-600 dark:text-red-400"
                      onClick={() => setDeleting(r)}
                      aria-label={`Hapus ${r.name}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden sm:block card overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Produk</th>
                  <th>Kategori</th>
                  <th>Masa Simpan</th>
                  <th className="text-right">Stok Min</th>
                  <th>Link Online</th>
                  <th>Status</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id} className="tabular-nums">
                    <td className="font-semibold">{r.sku}</td>
                    <td>
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        {r.unit}
                      </div>
                    </td>
                    <td>
                      {r.category_name ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{
                              backgroundColor: r.category_color ?? "#64748b",
                            }}
                            aria-hidden="true"
                          />
                          {r.category_name}
                        </span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td>
                      {r.is_perishable ? (
                        <span>
                          {formatShelfLifeLabel(r.default_shelf_life_hours)}
                          <span
                            className="block text-xs"
                            style={{ color: "var(--muted)" }}
                          >
                            Warn {formatShelfLifeLabel(r.expiry_warning_hours)}
                          </span>
                        </span>
                      ) : (
                        <span style={{ color: "var(--muted)" }}>
                          Non-perishable
                        </span>
                      )}
                    </td>
                    <td className="text-right">
                      {r.min_stock > 0 ? r.min_stock : "-"}
                    </td>
                    <td>
                      {r.variant_name ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                          <Link2 size={12} aria-hidden="true" />
                          {r.variant_name}
                        </span>
                      ) : (
                        <span className="text-xs" style={{ color: "var(--muted)" }}>
                          -
                        </span>
                      )}
                    </td>
                    <td>
                      <ProductStatusDot active={r.is_active} />
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          className="btn-ghost h-8 px-2 text-xs"
                          disabled={pending}
                          onClick={() => onToggle(r)}
                        >
                          {r.is_active ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        <button
                          type="button"
                          className="btn-ghost h-8 w-8 p-0"
                          onClick={() => openEdit(r)}
                          aria-label={`Edit ${r.name}`}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-ghost h-8 w-8 p-0 text-red-600 dark:text-red-400"
                          onClick={() => setDeleting(r)}
                          aria-label={`Hapus ${r.name}`}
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
        </>
      )}

      {open && (
        <ProductFormModal
          key={editing?.id ?? "new-inv-prod"}
          open
          editing={editing}
          categories={categories}
          variants={variants}
          busy={pending}
          onClose={() => setOpen(false)}
          onSubmit={onSubmit}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={onConfirmDelete}
        title="Hapus Produk Stok"
        message={
          <>
            Produk <b>&quot;{deleting?.name}&quot;</b> akan dihapus. Untuk
            menonaktifkan tanpa menghapus histori stok, gunakan tombol{" "}
            <strong>Nonaktifkan</strong>.
          </>
        }
        busy={pending}
      />
    </div>
  );
}
