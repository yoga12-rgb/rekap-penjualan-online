"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
  Users,
  Video,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/Toast";
import { cn } from "@/lib/utils";
import {
  createTikTokAccount,
  createTikTokEditor,
  deleteTikTokAccount,
  deleteTikTokEditor,
  importEditorsFromProfiles,
  toggleTikTokAccountActive,
  toggleTikTokEditorActive,
  updateTikTokAccount,
  updateTikTokEditor,
} from "./actions";
import {
  extractTikTokUsernameFromUrl,
  getTikTokAccountHref,
  type TikTokAccount,
  type TikTokEditor,
} from "./tiktokData";

type Option = { id: string; name: string };

export function TikTokManageTab({
  role,
  myOutletId,
  outlets,
  accounts,
  editors,
  loadError,
  initialOutletFilter,
  onReload,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  accounts: TikTokAccount[];
  editors: TikTokEditor[];
  loadError: string | null;
  initialOutletFilter: string;
  onReload: () => void;
}) {
  const router = useRouter();
  const filterId = useId();
  const [outletFilter, setOutletFilter] = useState(
    role === "super_admin" ? initialOutletFilter : "",
  );
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<TikTokAccount | null>(
    null,
  );
  const [deletingAccount, setDeletingAccount] = useState<TikTokAccount | null>(
    null,
  );

  const [editorModalOpen, setEditorModalOpen] = useState(false);
  const [editingEditor, setEditingEditor] = useState<TikTokEditor | null>(null);
  const [deletingEditor, setDeletingEditor] = useState<TikTokEditor | null>(
    null,
  );

  const [pending, startTransition] = useTransition();
  const [importPending, startImport] = useTransition();

  const visibleAccounts = useMemo(
    () =>
      accounts.filter(
        (acc) => !outletFilter || acc.outlet_id === outletFilter,
      ),
    [accounts, outletFilter],
  );

  const visibleEditors = useMemo(
    () =>
      editors.filter((ed) => !outletFilter || ed.outlet_id === outletFilter),
    [editors, outletFilter],
  );

  function openCreateAccount() {
    setEditingAccount(null);
    setAccountModalOpen(true);
  }

  function openEditAccount(account: TikTokAccount) {
    setEditingAccount(account);
    setAccountModalOpen(true);
  }

  function openCreateEditor() {
    setEditingEditor(null);
    setEditorModalOpen(true);
  }

  function openEditEditor(editor: TikTokEditor) {
    setEditingEditor(editor);
    setEditorModalOpen(true);
  }

  function handleImportEditors() {
    startImport(async () => {
      const res = await importEditorsFromProfiles(outletFilter || undefined);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      if ((res?.importedCount ?? 0) > 0) {
        toast(
          `Berhasil menambahkan ${res.importedCount} anggota dari Akun Kasir`,
          "success",
        );
        router.refresh();
      } else {
        toast("Semua akun kasir pada cakupan ini sudah terdaftar", "info");
      }
    });
  }

  function handleToggleAccount(account: TikTokAccount) {
    startTransition(async () => {
      const res = await toggleTikTokAccountActive(
        account.id,
        !account.is_active,
      );
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        `Akun @${account.username} ${!account.is_active ? "diaktifkan" : "dinonaktifkan"}`,
        "success",
      );
      router.refresh();
    });
  }

  function handleConfirmDeleteAccount() {
    if (!deletingAccount) return;
    startTransition(async () => {
      const res = await deleteTikTokAccount(deletingAccount.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(`Akun @${deletingAccount.username} dihapus`, "success");
      setDeletingAccount(null);
      router.refresh();
    });
  }

  function handleToggleEditor(editor: TikTokEditor) {
    startTransition(async () => {
      const res = await toggleTikTokEditorActive(editor.id, !editor.is_active);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        `${editor.name} ${!editor.is_active ? "diaktifkan" : "dinonaktifkan"}`,
        "success",
      );
      router.refresh();
    });
  }

  function handleConfirmDeleteEditor() {
    if (!deletingEditor) return;
    startTransition(async () => {
      const res = await deleteTikTokEditor(deletingEditor.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(`${deletingEditor.name} dihapus`, "success");
      setDeletingEditor(null);
      router.refresh();
    });
  }

  if (loadError) {
    return (
      <ErrorState
        title="Data akun & tim TikTok gagal dimuat"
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
              Filter Outlet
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
            Setiap outlet dapat memiliki lebih dari satu akun TikTok dan daftar
            anggota tim/editor sendiri.
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Panel Akun TikTok */}
        <div className="card p-3 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <Video size={17} />
                Akun TikTok ({visibleAccounts.length})
              </h2>
              <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                Daftar akun TikTok yang dikelola tim kasir per outlet.
              </p>
            </div>
            <button
              type="button"
              className="btn-primary h-9 px-3 text-xs sm:text-sm"
              onClick={openCreateAccount}
              disabled={role === "kasir" && !myOutletId}
            >
              <Plus size={15} />
              Tambah Akun
            </button>
          </div>

          {visibleAccounts.length === 0 ? (
            <EmptyState
              title="Belum ada akun TikTok"
              description="Tambahkan minimal satu akun TikTok agar kasir dapat mencatat hasil upload."
              action={
                <button
                  type="button"
                  className="btn-primary"
                  onClick={openCreateAccount}
                  disabled={role === "kasir" && !myOutletId}
                >
                  <Plus size={15} />
                  Tambah Akun TikTok
                </button>
              }
            />
          ) : (
            <div className="space-y-2">
              {visibleAccounts.map((acc) => {
                const accountHref = getTikTokAccountHref(
                  acc.username,
                  acc.account_url,
                );
                return (
                <div
                  key={acc.id}
                  className="rounded-lg border p-3 flex items-start justify-between gap-2"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={accountHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-sm inline-flex items-center gap-1 hover:underline"
                      >
                        @{acc.username}
                        <ExternalLink size={12} />
                      </a>
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                          acc.is_active
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200"
                            : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
                        )}
                      >
                        {acc.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>
                    {acc.display_name && (
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        {acc.display_name}
                      </div>
                    )}
                    <div>
                      <a
                        href={accountHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline dark:text-red-400 break-all"
                      >
                        {accountHref}
                        <ExternalLink size={11} className="shrink-0" />
                      </a>
                    </div>
                    {role === "super_admin" && acc.outlets?.name && (
                      <div>
                        <span className="badge text-[11px]">
                          {acc.outlets.name}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      className="btn-outline h-8 px-2 text-xs"
                      onClick={() => handleToggleAccount(acc)}
                      disabled={pending}
                    >
                      {acc.is_active ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost p-2"
                      aria-label={`Edit @${acc.username}`}
                      onClick={() => openEditAccount(acc)}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost p-2 text-red-600 dark:text-red-400"
                      aria-label={`Hapus @${acc.username}`}
                      onClick={() => setDeletingAccount(acc)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Panel Tim / Editor */}
        <div className="card p-3 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <Users size={17} />
                Anggota Tim / Editor ({visibleEditors.length})
              </h2>
              <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                Dipakai sebagai pilihan &quot;Siapa yang Edit&quot; dan radar
                pembuat konten.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-outline h-9 px-2.5 text-xs"
                onClick={handleImportEditors}
                disabled={importPending || (role === "kasir" && !myOutletId)}
                title="Ambil nama dari Akun Login Kasir yang sudah ada"
              >
                <Download size={14} />
                {importPending ? "Mengimpor..." : "Import dari Akun Kasir"}
              </button>
              <button
                type="button"
                className="btn-primary h-9 px-3 text-xs sm:text-sm"
                onClick={openCreateEditor}
                disabled={role === "kasir" && !myOutletId}
              >
                <Plus size={15} />
                Tambah Anggota
              </button>
            </div>
          </div>

          {visibleEditors.length === 0 ? (
            <EmptyState
              title="Belum ada anggota tim / editor"
              description="Tambahkan anggota tim kasir atau klik Import dari Akun Kasir agar monitoring 0 konten akurat."
              action={
                <button
                  type="button"
                  className="btn-primary"
                  onClick={openCreateEditor}
                  disabled={role === "kasir" && !myOutletId}
                >
                  <Plus size={15} />
                  Tambah Anggota Tim
                </button>
              }
            />
          ) : (
            <div className="space-y-2">
              {visibleEditors.map((ed) => (
                <div
                  key={ed.id}
                  className="rounded-lg border p-3 flex items-start justify-between gap-2"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm">{ed.name}</span>
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                          ed.is_active
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200"
                            : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
                        )}
                      >
                        {ed.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {role === "super_admin" && ed.outlets?.name && (
                        <span className="badge text-[11px]">
                          {ed.outlets.name}
                        </span>
                      )}
                      {ed.profile_id && (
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
                      onClick={() => handleToggleEditor(ed)}
                      disabled={pending}
                    >
                      {ed.is_active ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost p-2"
                      aria-label={`Edit ${ed.name}`}
                      onClick={() => openEditEditor(ed)}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost p-2 text-red-600 dark:text-red-400"
                      aria-label={`Hapus ${ed.name}`}
                      onClick={() => setDeletingEditor(ed)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal Akun TikTok */}
      <Modal
        open={accountModalOpen}
        onClose={() => !pending && setAccountModalOpen(false)}
        title={editingAccount ? "Edit Akun TikTok" : "Tambah Akun TikTok"}
        size="md"
      >
        <AccountForm
          key={editingAccount?.id ?? "new-account"}
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          defaultOutletId={
            editingAccount?.outlet_id ||
            (role === "kasir" ? myOutletId ?? "" : outletFilter || outlets[0]?.id || "")
          }
          account={editingAccount}
          onDone={() => {
            setAccountModalOpen(false);
            setEditingAccount(null);
            router.refresh();
          }}
          onCancel={() => setAccountModalOpen(false)}
        />
      </Modal>

      {/* Modal Anggota Tim / Editor */}
      <Modal
        open={editorModalOpen}
        onClose={() => !pending && setEditorModalOpen(false)}
        title={
          editingEditor
            ? "Edit Anggota Tim / Editor"
            : "Tambah Anggota Tim / Editor"
        }
        size="md"
      >
        <EditorForm
          key={editingEditor?.id ?? "new-editor"}
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          defaultOutletId={
            editingEditor?.outlet_id ||
            (role === "kasir" ? myOutletId ?? "" : outletFilter || outlets[0]?.id || "")
          }
          editor={editingEditor}
          onDone={() => {
            setEditorModalOpen(false);
            setEditingEditor(null);
            router.refresh();
          }}
          onCancel={() => setEditorModalOpen(false)}
        />
      </Modal>

      {/* Konfirmasi Hapus Akun */}
      <ConfirmDialog
        open={Boolean(deletingAccount)}
        onClose={() => setDeletingAccount(null)}
        onConfirm={handleConfirmDeleteAccount}
        title="Hapus Akun TikTok"
        busy={pending}
        message={
          deletingAccount && (
            <div className="space-y-1">
              <div className="font-semibold">
                Hapus akun @{deletingAccount.username}?
              </div>
              <div className="text-xs opacity-90">
                Jika akun ini sudah memiliki catatan upload, sistem akan
                menyarankan menonaktifkannya agar riwayat tetap aman.
              </div>
            </div>
          )
        }
      />

      {/* Konfirmasi Hapus Editor */}
      <ConfirmDialog
        open={Boolean(deletingEditor)}
        onClose={() => setDeletingEditor(null)}
        onConfirm={handleConfirmDeleteEditor}
        title="Hapus Anggota Tim / Editor"
        busy={pending}
        message={
          deletingEditor && (
            <div className="space-y-1">
              <div className="font-semibold">
                Hapus {deletingEditor.name} dari daftar tim?
              </div>
              <div className="text-xs opacity-90">
                Jika sudah memiliki riwayat konten, nonaktifkan saja agar data
                laporan tetap tercatat.
              </div>
            </div>
          )
        }
      />
    </div>
  );
}

function AccountForm({
  role,
  myOutletId,
  outlets,
  defaultOutletId,
  account,
  onDone,
  onCancel,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  defaultOutletId: string;
  account: TikTokAccount | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const [pending, start] = useTransition();
  const [outletId, setOutletId] = useState(defaultOutletId);
  const [username, setUsername] = useState(account?.username ?? "");
  const [accountUrl, setAccountUrl] = useState(account?.account_url ?? "");
  const [displayName, setDisplayName] = useState(account?.display_name ?? "");
  const [isActive, setIsActive] = useState(account ? account.is_active : true);

  function handleAccountUrlChange(value: string) {
    setAccountUrl(value);
    if (!username.trim()) {
      const extracted = extractTikTokUsernameFromUrl(value);
      if (extracted) {
        setUsername(extracted);
      }
    }
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (account) {
      fd.set("is_active", isActive ? "true" : "false");
    }
    start(async () => {
      const res = account
        ? await updateTikTokAccount(account.id, fd)
        : await createTikTokAccount(fd);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        account ? "Akun TikTok diperbarui" : "Akun TikTok ditambahkan",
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
        <label className="label" htmlFor={`${formId}-username`}>
          Username TikTok
        </label>
        <input
          id={`${formId}-username`}
          name="username"
          type="text"
          className="input"
          placeholder="Contoh: @rajaklana.solo"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
        />
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          Gunakan huruf, angka, titik, atau underscore (awalan @ otomatis
          dirapikan).
        </p>
      </div>

      <div>
        <label className="label" htmlFor={`${formId}-account-url`}>
          Link Akun TikTok
        </label>
        <input
          id={`${formId}-account-url`}
          name="account_url"
          type="url"
          className="input"
          placeholder="https://www.tiktok.com/@username atau https://vt.tiktok.com/..."
          value={accountUrl}
          onChange={(e) => handleAccountUrlChange(e.target.value)}
        />
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          Opsional: jika dikosongkan otomatis diisi ke{" "}
          <code>https://www.tiktok.com/@username</code>.
        </p>
      </div>

      <div>
        <label className="label" htmlFor={`${formId}-display`}>
          Nama / Label Akun (opsional)
        </label>
        <input
          id={`${formId}-display`}
          name="display_name"
          type="text"
          maxLength={80}
          className="input"
          placeholder="Contoh: Akun Utama, Akun Promo Malam"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
      </div>

      {account && (
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          <span>Akun aktif (dipantau di radar &amp; pilihan input)</span>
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

function EditorForm({
  role,
  myOutletId,
  outlets,
  defaultOutletId,
  editor,
  onDone,
  onCancel,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  defaultOutletId: string;
  editor: TikTokEditor | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const [pending, start] = useTransition();
  const [outletId, setOutletId] = useState(defaultOutletId);
  const [name, setName] = useState(editor?.name ?? "");
  const [isActive, setIsActive] = useState(editor ? editor.is_active : true);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (editor) {
      fd.set("is_active", isActive ? "true" : "false");
    }
    start(async () => {
      const res = editor
        ? await updateTikTokEditor(editor.id, fd)
        : await createTikTokEditor(fd);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        editor ? "Data anggota tim diperbarui" : "Anggota tim ditambahkan",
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
          Nama Anggota Tim / Editor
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

      {editor && (
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          <span>Anggota aktif (dipantau di watchlist 0 konten)</span>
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
