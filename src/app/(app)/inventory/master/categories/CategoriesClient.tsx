"use client";

import { useState, useTransition } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "@/components/Toast";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import type { CachedInvCategoryRow } from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import {
  createInvCategory,
  deleteInvCategory,
  toggleInvCategoryActive,
  updateInvCategory,
} from "./actions";

function CategoryStatusDot({ active }: { active: boolean }) {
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

export function CategoriesClient({ rows }: { rows: CachedInvCategoryRow[] }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CachedInvCategoryRow | null>(null);
  const [deleting, setDeleting] = useState<CachedInvCategoryRow | null>(null);
  const [pending, start] = useTransition();

  function openCreate() {
    setEditing(null);
    setOpen(true);
  }
  function openEdit(r: CachedInvCategoryRow) {
    setEditing(r);
    setOpen(true);
  }

  function onSubmit(form: HTMLFormElement) {
    const fd = new FormData(form);
    if (!fd.has("is_active")) fd.set("is_active", "false");
    start(async () => {
      const res = editing
        ? await updateInvCategory(editing.id, fd)
        : await createInvCategory(fd);
      if (res?.error) toast(res.error, "error");
      else {
        toast("Kategori tersimpan", "success");
        setOpen(false);
      }
    });
  }

  function onToggle(r: CachedInvCategoryRow) {
    start(async () => {
      const res = await toggleInvCategoryActive(r.id, !r.is_active);
      if (res?.error) toast(res.error, "error");
      else
        toast(
          r.is_active ? "Kategori dinonaktifkan" : "Kategori diaktifkan",
          "success",
        );
    });
  }

  function onConfirmDelete() {
    if (!deleting) return;
    start(async () => {
      const res = await deleteInvCategory(deleting.id);
      setDeleting(null);
      if (res?.error) toast(res.error, "error");
      else toast("Kategori dihapus", "success");
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Kategori Stok
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Kelompokkan produk inventori &amp; kemasan agar stok dan laporan EOD
            rapi.
          </p>
        </div>
        <button className="btn-primary" onClick={openCreate}>
          + Tambah Kategori
        </button>
      </div>

      {!rows.length ? (
        <EmptyState
          title="Belum ada kategori"
          description="Tambahkan kategori produk stok terlebih dahulu."
        />
      ) : (
        <>
          <div className="space-y-2.5 sm:hidden">
            {rows.map((r) => (
              <div key={r.id} className="card space-y-2.5 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: r.color ?? "#64748b" }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-sm truncate">
                        {r.name}
                      </span>
                    </div>
                    <div
                      className="mt-0.5 text-xs tabular-nums"
                      style={{ color: "var(--muted)" }}
                    >
                      Kode: {r.code} · Urutan: {r.sort_order}
                    </div>
                  </div>
                  <CategoryStatusDot active={r.is_active} />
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
                      aria-label={`Edit kategori ${r.name}`}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost h-9 w-9 p-0 text-red-600 dark:text-red-400"
                      onClick={() => setDeleting(r)}
                      aria-label={`Hapus kategori ${r.name}`}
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
                  <th>Urutan</th>
                  <th>Kode</th>
                  <th>Nama Kategori</th>
                  <th>Status</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="tabular-nums">{r.sort_order}</td>
                    <td className="tabular-nums font-medium">{r.code}</td>
                    <td>
                      <span className="inline-flex items-center gap-2 font-medium">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: r.color ?? "#64748b" }}
                          aria-hidden="true"
                        />
                        {r.name}
                      </span>
                    </td>
                    <td>
                      <CategoryStatusDot active={r.is_active} />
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
                          aria-label={`Edit kategori ${r.name}`}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-ghost h-8 w-8 p-0 text-red-600 dark:text-red-400"
                          onClick={() => setDeleting(r)}
                          aria-label={`Hapus kategori ${r.name}`}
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

      <Modal
        key={editing?.id ?? "new-inv-cat"}
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        title={editing ? "Edit Kategori Stok" : "Tambah Kategori Stok"}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(e.currentTarget);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="inv-cat-code" className="label mb-1 block">
                Kode
              </label>
              <input
                id="inv-cat-code"
                name="code"
                className="input lowercase tabular-nums"
                maxLength={40}
                defaultValue={editing?.code ?? ""}
                placeholder="Mis. ag, bs, box"
                required
              />
            </div>
            <div>
              <label htmlFor="inv-cat-name" className="label mb-1 block">
                Nama Kategori
              </label>
              <input
                id="inv-cat-name"
                name="name"
                className="input"
                maxLength={100}
                defaultValue={editing?.name ?? ""}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
            <div>
              <label htmlFor="inv-cat-color" className="label mb-1 block">
                Warna Dot
              </label>
              <input
                id="inv-cat-color"
                name="color"
                type="color"
                className="input h-10 p-1"
                defaultValue={editing?.color ?? "#64748b"}
              />
            </div>
            <div>
              <label htmlFor="inv-cat-sort" className="label mb-1 block">
                Urutan
              </label>
              <input
                id="inv-cat-sort"
                name="sort_order"
                type="number"
                min={0}
                className="input tabular-nums"
                defaultValue={editing?.sort_order ?? 0}
              />
            </div>
            <label
              htmlFor="inv-cat-active"
              className="flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-slate-50/90 px-3 text-sm font-medium dark:bg-slate-800/45"
            >
              <input
                id="inv-cat-active"
                name="is_active"
                type="checkbox"
                value="true"
                defaultChecked={editing?.is_active ?? true}
                className="h-4 w-4 rounded accent-[#b91c1c]"
              />
              <span>Aktif</span>
            </label>
          </div>

          <div
            className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              className="btn-outline"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Batal
            </button>
            <button type="submit" className="btn-primary" disabled={pending}>
              {pending ? "Menyimpan..." : "Simpan"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={onConfirmDelete}
        title="Hapus Kategori Stok"
        message={
          <>
            Kategori <b>&quot;{deleting?.name}&quot;</b> akan dihapus. Produk di
            dalamnya akan menjadi tanpa kategori.
          </>
        }
        busy={pending}
      />
    </div>
  );
}
