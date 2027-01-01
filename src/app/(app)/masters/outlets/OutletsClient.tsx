"use client";
import { useState, useTransition } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { toast } from "@/components/Toast";
import { formatDateKeyID, isoToWIBDateKey } from "@/lib/date";
import { cn } from "@/lib/utils";
import {
  createOutlet,
  deleteOutlet,
  toggleOutletActive,
  updateOutlet,
} from "./actions";

type Row = {
  id: string;
  code: string | null;
  name: string;
  location_type: "central_kitchen" | "outlet";
  is_active: boolean;
  created_at: string;
};

function LocationStatusDot({ active }: { active: boolean }) {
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

export function OutletsClient({ rows }: { rows: Row[] }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [pending, start] = useTransition();

  function openCreate() {
    setEditing(null);
    setOpen(true);
  }
  function openEdit(r: Row) {
    setEditing(r);
    setOpen(true);
  }

  async function onSubmit(form: HTMLFormElement) {
    const fd = new FormData(form);
    if (!fd.has("is_active")) fd.set("is_active", "false");
    start(async () => {
      const res = editing
        ? await updateOutlet(editing.id, fd)
        : await createOutlet(fd);
      if (res?.error) toast(res.error, "error");
      else {
        toast("Lokasi tersimpan", "success");
        setOpen(false);
      }
    });
  }

  function onToggleActive(r: Row) {
    start(async () => {
      const res = await toggleOutletActive(r.id, !r.is_active);
      if (res?.error) toast(res.error, "error");
      else toast(r.is_active ? "Lokasi dinonaktifkan" : "Lokasi diaktifkan", "success");
    });
  }

  function onConfirmDelete() {
    if (!deleting) return;
    start(async () => {
      const res = await deleteOutlet(deleting.id);
      setDeleting(null);
      if (res?.error) toast(res.error, "error");
      else toast("Dihapus", "success");
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Master Outlet &amp; Lokasi
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Kelola outlet retail dan lokasi produksi (central kitchen) untuk
            seluruh modul operasional &amp; stok.
          </p>
        </div>
        <button className="btn-primary" onClick={openCreate}>
          + Tambah Lokasi
        </button>
      </div>
      {!rows.length ? (
        <EmptyState
          title="Belum ada data"
          description="Belum ada outlet atau lokasi produksi terdaftar."
        />
      ) : (
        <>
          <div className="space-y-2.5 sm:hidden">
            {rows.map((r) => (
              <div key={r.id} className="card space-y-2.5 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-sm truncate">
                        {r.name}
                      </span>
                      {r.code && (
                        <span className="badge tabular-nums">{r.code}</span>
                      )}
                    </div>
                    <div
                      className="text-xs tabular-nums"
                      style={{ color: "var(--muted)" }}
                    >
                      {r.location_type === "central_kitchen"
                        ? "Central Kitchen"
                        : "Outlet Retail"}{" "}
                      · Dibuat: {formatDateKeyID(isoToWIBDateKey(r.created_at))}
                    </div>
                  </div>
                  <LocationStatusDot active={r.is_active} />
                </div>
                <div
                  className="flex items-center justify-between gap-2 border-t pt-2"
                  style={{ borderColor: "var(--border)" }}
                >
                  <button
                    type="button"
                    className="btn-outline h-8 px-2.5 text-xs"
                    disabled={pending}
                    onClick={() => onToggleActive(r)}
                  >
                    {r.is_active ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      className="btn-ghost h-9 w-9 p-0"
                      onClick={() => openEdit(r)}
                      title={`Edit ${r.name}`}
                      aria-label={`Edit ${r.name}`}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost text-red-600 dark:text-red-400 h-9 w-9 p-0"
                      onClick={() => setDeleting(r)}
                      title={`Hapus ${r.name}`}
                      aria-label={`Hapus ${r.name}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="card hidden overflow-x-auto sm:block">
            <table className="table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Nama</th>
                  <th>Tipe</th>
                  <th>Status</th>
                  <th>Dibuat</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="align-middle tabular-nums font-semibold">
                      {r.code ?? "-"}
                    </td>
                    <td className="font-medium align-middle">{r.name}</td>
                    <td className="align-middle">
                      <span className="badge">
                        {r.location_type === "central_kitchen"
                          ? "Central Kitchen"
                          : "Outlet"}
                      </span>
                    </td>
                    <td className="align-middle">
                      <LocationStatusDot active={r.is_active} />
                    </td>
                    <td
                      className="align-middle tabular-nums"
                      style={{ color: "var(--muted)" }}
                    >
                      {formatDateKeyID(isoToWIBDateKey(r.created_at))}
                    </td>
                    <td className="text-right whitespace-nowrap py-2 align-middle">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          className="btn-ghost h-8 px-2 text-xs"
                          disabled={pending}
                          onClick={() => onToggleActive(r)}
                        >
                          {r.is_active ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        <button
                          type="button"
                          className="btn-ghost h-8 w-8 p-0"
                          onClick={() => openEdit(r)}
                          title={`Edit ${r.name}`}
                          aria-label={`Edit ${r.name}`}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-ghost text-red-600 dark:text-red-400 h-8 w-8 p-0"
                          onClick={() => setDeleting(r)}
                          title={`Hapus ${r.name}`}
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

      <Modal
        key={editing?.id ?? "new-outlet"}
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        title={editing ? "Edit Lokasi" : "Tambah Lokasi"}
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
              <label htmlFor="outlet-name" className="label mb-1 block">
                Nama Lokasi
              </label>
              <input
                id="outlet-name"
                className="input"
                name="name"
                defaultValue={editing?.name ?? ""}
                required
              />
            </div>
            <div>
              <label htmlFor="outlet-code" className="label mb-1 block">
                Kode Lokasi (opsional)
              </label>
              <input
                id="outlet-code"
                className="input uppercase tabular-nums"
                name="code"
                maxLength={20}
                placeholder="Mis. PRO, CLD, PML"
                defaultValue={editing?.code ?? ""}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
            <div>
              <label htmlFor="outlet-type" className="label mb-1 block">
                Tipe Lokasi
              </label>
              <select
                id="outlet-type"
                className="input"
                name="location_type"
                defaultValue={editing?.location_type ?? "outlet"}
              >
                <option value="outlet">Outlet Retail</option>
                <option value="central_kitchen">Central Kitchen (Produksi)</option>
              </select>
            </div>
            <label
              htmlFor="outlet-active"
              className="flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-slate-50/90 px-3 text-sm font-medium dark:bg-slate-800/45"
            >
              <input
                id="outlet-active"
                type="checkbox"
                name="is_active"
                value="true"
                defaultChecked={editing?.is_active ?? true}
                className="h-4 w-4 rounded accent-[#b91c1c]"
              />
              <span>Lokasi aktif</span>
            </label>
          </div>

          <div
            className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              className="btn-outline"
              onClick={() => setOpen(false)}
              disabled={pending}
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
        title="Hapus Lokasi"
        message={
          <>
            Lokasi <b>&quot;{deleting?.name}&quot;</b> akan dihapus permanen.
            Untuk menonaktifkan tanpa menghapus histori, gunakan tombol{" "}
            <strong>Nonaktifkan</strong>.
          </>
        }
        busy={pending}
      />
    </div>
  );
}
