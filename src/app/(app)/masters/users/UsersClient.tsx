"use client";
import { useState, useTransition } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { toast } from "@/components/Toast";
import { cn } from "@/lib/utils";
import {
  createUser,
  deleteUser,
  toggleUserActive,
  updateUser,
} from "./actions";

type Outlet = {
  id: string;
  name: string;
  location_type: "central_kitchen" | "outlet";
};
type Row = {
  id: string;
  full_name: string | null;
  role: "super_admin" | "kasir";
  outlet_id: string | null;
  is_active: boolean;
  email: string | null;
};

function UserStatusDot({ active }: { active: boolean }) {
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

export function UsersClient({
  currentAdminId,
  rows,
  outlets,
}: {
  currentAdminId: string;
  rows: Row[];
  outlets: Outlet[];
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [formRole, setFormRole] = useState<"super_admin" | "kasir">("kasir");
  const [formOutletId, setFormOutletId] = useState("");
  const [pending, start] = useTransition();

  function openCreate() {
    setEditing(null);
    setFormRole("kasir");
    setFormOutletId("");
    setOpen(true);
  }
  function openEdit(r: Row) {
    setEditing(r);
    setFormRole(r.role);
    setFormOutletId(r.role === "kasir" ? (r.outlet_id ?? "") : "");
    setOpen(true);
  }

  async function onSubmit(form: HTMLFormElement) {
    const fd = new FormData(form);
    start(async () => {
      const res = editing
        ? await updateUser(editing.id, fd)
        : await createUser(fd);
      if (res?.error) toast(res.error, "error");
      else {
        toast("Tersimpan", "success");
        setOpen(false);
      }
    });
  }

  function onToggleActive(r: Row) {
    start(async () => {
      const res = await toggleUserActive(r.id, !r.is_active);
      if (res?.error) toast(res.error, "error");
      else
        toast(
          r.is_active ? "Akun dinonaktifkan & diblokir login" : "Akun diaktifkan kembali",
          "success",
        );
    });
  }

  function onConfirmDelete() {
    if (!deleting) return;
    start(async () => {
      const res = await deleteUser(deleting.id);
      setDeleting(null);
      if (res?.error) toast(res.error, "error");
      else toast("Dihapus", "success");
    });
  }

  function formatLocationLabel(id: string | null) {
    const loc = outlets.find((o) => o.id === id);
    if (!loc) return "-";
    return loc.location_type === "central_kitchen"
      ? `${loc.name} (Central Kitchen)`
      : loc.name;
  }

  function roleBadgeLabel(r: Row) {
    if (r.role === "super_admin") return "Super Admin";
    const loc = outlets.find((o) => o.id === r.outlet_id);
    if (loc?.location_type === "central_kitchen") return "Produksi";
    return "Kasir";
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Akun Kasir, Produksi &amp; Admin
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Kelola hak akses login outlet, staf dapur produksi, status aktif,
            dan administrator sistem.
          </p>
        </div>
        <button className="btn-primary" onClick={openCreate}>
          + Tambah Akun
        </button>
      </div>

      <div className="space-y-2.5 sm:hidden">
        {rows.map((r) => (
          <div key={r.id} className="card p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="font-semibold text-sm truncate">
                  {r.full_name ?? r.email ?? "User"}
                </div>
                <div
                  className="text-xs break-all"
                  style={{ color: "var(--muted)" }}
                >
                  {r.email ?? "-"}
                </div>
              </div>
              <UserStatusDot active={r.is_active} />
            </div>
            <div
              className="flex flex-wrap items-center gap-2 pt-2 border-t text-xs"
              style={{ borderColor: "var(--border)" }}
            >
              <span className="badge">{roleBadgeLabel(r)}</span>
              {r.role === "kasir" && (
                <span style={{ color: "var(--muted)" }}>
                  Lokasi:{" "}
                  <strong className="text-[color:var(--fg)]">
                    {formatLocationLabel(r.outlet_id)}
                  </strong>
                </span>
              )}
            </div>
            <div
              className="flex items-center justify-between gap-2 pt-2 border-t"
              style={{ borderColor: "var(--border)" }}
            >
              {r.id !== currentAdminId ? (
                <button
                  type="button"
                  className="btn-outline h-8 px-2.5 text-xs"
                  disabled={pending}
                  onClick={() => onToggleActive(r)}
                >
                  {r.is_active ? "Nonaktifkan" : "Aktifkan"}
                </button>
              ) : (
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  Akun Anda
                </span>
              )}
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  className="btn-ghost h-9 w-9 p-0"
                  onClick={() => openEdit(r)}
                  title={`Edit ${r.full_name ?? r.email}`}
                  aria-label={`Edit ${r.full_name ?? r.email}`}
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  className="btn-ghost text-red-600 dark:text-red-400 h-9 w-9 p-0"
                  onClick={() => setDeleting(r)}
                  title={`Hapus ${r.full_name ?? r.email}`}
                  aria-label={`Hapus ${r.full_name ?? r.email}`}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          </div>
        ))}
        {!rows.length && (
          <div className="card p-3">
            <EmptyState
              title="Belum ada akun"
              description="Belum ada akun kasir atau admin."
            />
          </div>
        )}
      </div>

      <div className="hidden sm:block card overflow-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Nama</th>
              <th>Email</th>
              <th>Role</th>
              <th>Lokasi</th>
              <th>Status</th>
              <th className="text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="font-medium align-middle">{r.full_name}</td>
                <td className="align-middle" style={{ color: "var(--muted)" }}>
                  {r.email}
                </td>
                <td className="align-middle">
                  <span className="badge">{roleBadgeLabel(r)}</span>
                </td>
                <td className="align-middle">
                  {r.role === "kasir" ? formatLocationLabel(r.outlet_id) : "-"}
                </td>
                <td className="align-middle">
                  <UserStatusDot active={r.is_active} />
                </td>
                <td className="text-right whitespace-nowrap py-2 align-middle">
                  <div className="flex items-center justify-end gap-1">
                    {r.id !== currentAdminId && (
                      <button
                        type="button"
                        className="btn-ghost h-8 px-2 text-xs"
                        disabled={pending}
                        onClick={() => onToggleActive(r)}
                      >
                        {r.is_active ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-ghost h-8 w-8 p-0"
                      onClick={() => openEdit(r)}
                      title={`Edit ${r.full_name ?? r.email}`}
                      aria-label={`Edit ${r.full_name ?? r.email}`}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost text-red-600 dark:text-red-400 h-8 w-8 p-0"
                      onClick={() => setDeleting(r)}
                      title={`Hapus ${r.full_name ?? r.email}`}
                      aria-label={`Hapus ${r.full_name ?? r.email}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={6}>
                  <EmptyState
                    title="Belum ada akun"
                    description="Belum ada akun kasir atau admin."
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal
        key={editing?.id ?? "new-user"}
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        title={editing ? "Edit Akun" : "Tambah Akun"}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(e.currentTarget);
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          {!editing && (
            <>
              <div className="sm:col-span-2">
                <label htmlFor="user-email" className="label mb-1 block">
                  Email
                </label>
                <input
                  id="user-email"
                  className="input"
                  name="email"
                  type="email"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="user-password" className="label mb-1 block">
                  Password
                </label>
                <input
                  id="user-password"
                  className="input"
                  name="password"
                  type="password"
                  minLength={8}
                  required
                />
              </div>
            </>
          )}
          {editing && (
            <div className="sm:col-span-2">
              <label htmlFor="user-new-password" className="label mb-1 block">
                Password Baru (opsional)
              </label>
              <input
                id="user-new-password"
                className="input"
                name="password"
                type="password"
                minLength={8}
                placeholder="Kosongkan jika tidak diubah"
              />
            </div>
          )}
          <div className="sm:col-span-2">
            <label htmlFor="user-full-name" className="label mb-1 block">
              Nama Lengkap
            </label>
            <input
              id="user-full-name"
              className="input"
              name="full_name"
              defaultValue={editing?.full_name ?? ""}
              required
            />
          </div>
          <div>
            <label htmlFor="user-role" className="label mb-1 block">
              Role
            </label>
            <select
              id="user-role"
              className="input"
              name="role"
              value={formRole}
              onChange={(e) => {
                const nextRole = e.target.value as "super_admin" | "kasir";
                setFormRole(nextRole);
                if (nextRole === "super_admin") setFormOutletId("");
              }}
            >
              <option value="kasir">Kasir / Staf Produksi</option>
              <option value="super_admin">Super Admin</option>
            </select>
          </div>
          <div>
            <label htmlFor="user-outlet" className="label mb-1 block">
              Lokasi (Outlet / Produksi)
            </label>
            <select
              id="user-outlet"
              className="input disabled:opacity-60 disabled:cursor-not-allowed"
              name="outlet_id"
              value={formOutletId}
              disabled={formRole === "super_admin"}
              onChange={(e) => setFormOutletId(e.target.value)}
            >
              <option value="">
                {formRole === "super_admin"
                  ? "Tidak perlu untuk admin"
                  : "-- pilih --"}
              </option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.location_type === "central_kitchen"
                    ? `${o.name} (Central Kitchen)`
                    : o.name}
                </option>
              ))}
            </select>
          </div>
          <div
            className="sm:col-span-2 flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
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
        title="Hapus Akun"
        message={
          <>
            Akun <b>&quot;{deleting?.full_name ?? deleting?.email}&quot;</b>{" "}
            akan dihapus permanen. Untuk memblokir login tanpa menghapus histori,
            gunakan tombol <strong>Nonaktifkan</strong>.
          </>
        }
        busy={pending}
      />
    </div>
  );
}
