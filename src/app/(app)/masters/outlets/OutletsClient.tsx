"use client";
import { useState, useTransition } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { toast } from "@/components/Toast";
import { formatDateKeyID, isoToWIBDateKey } from "@/lib/date";
import { createOutlet, updateOutlet, deleteOutlet } from "./actions";

type Row = { id: string; name: string; created_at: string };

export function OutletsClient({ rows }: { rows: Row[] }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [pending, start] = useTransition();

  function openCreate() { setEditing(null); setOpen(true); }
  function openEdit(r: Row) { setEditing(r); setOpen(true); }

  async function onSubmit(form: HTMLFormElement) {
    const fd = new FormData(form);
    start(async () => {
      const res = editing ? await updateOutlet(editing.id, fd) : await createOutlet(fd);
      if ((res as any)?.error) toast((res as any).error, "error");
      else { toast("Tersimpan", "success"); setOpen(false); }
    });
  }
  function onConfirmDelete() {
    if (!deleting) return;
    start(async () => {
      const res = await deleteOutlet(deleting.id);
      setDeleting(null);
      if ((res as any)?.error) toast((res as any).error, "error");
      else toast("Dihapus", "success");
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Master Outlet</h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Kelola daftar outlet aktif untuk pencatatan transaksi dan laporan operasional.
          </p>
        </div>
        <button className="btn-primary" onClick={openCreate}>+ Tambah Outlet</button>
      </div>
      {!rows.length ? (
        <EmptyState title="Belum ada data" description="Belum ada outlet terdaftar." />
      ) : (
        <>
          <div className="space-y-2.5 sm:hidden">
            {rows.map((r) => (
              <div key={r.id} className="card p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{r.name}</div>
                  <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                    Dibuat: {formatDateKeyID(isoToWIBDateKey(r.created_at))}
                  </div>
                </div>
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
            ))}
          </div>

          <div className="card hidden overflow-x-auto sm:block">
            <table className="table">
              <thead><tr><th>Nama</th><th>Dibuat</th><th className="text-right">Aksi</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="font-medium align-middle">{r.name}</td>
                    <td className="align-middle tabular-nums" style={{ color: "var(--muted)" }}>
                      {formatDateKeyID(isoToWIBDateKey(r.created_at))}
                    </td>
                    <td className="text-right whitespace-nowrap py-2 align-middle">
                      <div className="flex items-center justify-end gap-1">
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
      <Modal open={open} onClose={() => { if (!pending) setOpen(false); }} title={editing ? "Edit Outlet" : "Tambah Outlet"}>
        <form onSubmit={(e) => { e.preventDefault(); onSubmit(e.currentTarget); }} className="space-y-3">
          <div>
            <label htmlFor="outlet-name" className="label mb-1 block">Nama Outlet</label>
            <input id="outlet-name" className="input" name="name" defaultValue={editing?.name ?? ""} required />
          </div>
          <div className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end" style={{ borderColor: "var(--border)" }}>
            <button type="button" className="btn-outline" onClick={() => setOpen(false)} disabled={pending}>
              Batal
            </button>
            <button type="submit" className="btn-primary" disabled={pending}>{pending ? "Menyimpan..." : "Simpan"}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={onConfirmDelete}
        title="Hapus Outlet"
        message={
          <>
            Outlet <b>"{deleting?.name}"</b> akan dihapus permanen.
          </>
        }
        busy={pending}
      />
    </div>
  );
}
