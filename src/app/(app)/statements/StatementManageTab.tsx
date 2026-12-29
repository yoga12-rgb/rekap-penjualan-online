"use client";

import { useId, useState, useTransition } from "react";
import {
  Loader2,
  Pencil,
  PenLine,
  Plus,
  Tag,
  Trash2,
} from "lucide-react";
import { ColorPicker } from "@/components/ui/ColorPicker";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { SignaturePad } from "@/components/ui/SignaturePad";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay } from "@/lib/date";
import {
  createStatementCategory,
  deleteSpvSignatureProfile,
  deleteStatementCategory,
  saveSpvSignatureProfile,
  updateStatementCategory,
} from "./actions";
import type { SpvSignatureProfile, StatementCategory } from "./statementData";

export function StatementManageTab({
  userFullName,
  spvProfile,
  categories,
  loadError,
  onReload,
}: {
  userFullName: string;
  spvProfile: SpvSignatureProfile | null;
  categories: StatementCategory[];
  loadError: string | null;
  onReload: () => void;
}) {
  const baseId = useId();
  const [sigPending, startSigTransition] = useTransition();
  const [catPending, startCatTransition] = useTransition();
  const [deletePending, startDeleteTransition] = useTransition();

  // SPV signature profile state
  const [signerName, setSignerName] = useState(
    spvProfile?.signer_name ?? userFullName,
  );
  const [sigData, setSigData] = useState<string | null>(
    spvProfile?.signature_data ?? null,
  );
  const [confirmDeleteSig, setConfirmDeleteSig] = useState(false);

  // Category CRUD state
  const [showCatModal, setShowCatModal] = useState(false);
  const [editingCat, setEditingCat] = useState<StatementCategory | null>(null);
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catColor, setCatColor] = useState("#64748b");
  const [catSortOrder, setCatSortOrder] = useState("0");
  const [catActive, setCatActive] = useState(true);
  const [deletingCat, setDeletingCat] = useState<StatementCategory | null>(null);

  function openCreateCategory() {
    setEditingCat(null);
    setCatName("");
    setCatDesc("");
    setCatColor("#64748b");
    setCatSortOrder(String(categories.length + 1));
    setCatActive(true);
    setShowCatModal(true);
  }

  function openEditCategory(cat: StatementCategory) {
    setEditingCat(cat);
    setCatName(cat.name);
    setCatDesc(cat.description ?? "");
    setCatColor(cat.color || "#64748b");
    setCatSortOrder(String(cat.sort_order ?? 0));
    setCatActive(cat.is_active);
    setShowCatModal(true);
  }

  function handleSaveSpvProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!sigData) {
      toast("Gambar tanda tangan SPV terlebih dahulu", "error");
      return;
    }
    startSigTransition(async () => {
      const res = await saveSpvSignatureProfile({
        signer_name: signerName,
        signature_data: sigData,
      });
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Tanda tangan default SPV tersimpan", "success");
      onReload();
    });
  }

  function handleConfirmDeleteSpv() {
    startDeleteTransition(async () => {
      const res = await deleteSpvSignatureProfile();
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Tanda tangan default SPV dihapus", "success");
      setSigData(null);
      setConfirmDeleteSig(false);
      onReload();
    });
  }

  function handleSubmitCategory(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData();
    fd.set("name", catName);
    fd.set("description", catDesc);
    fd.set("color", catColor);
    fd.set("sort_order", catSortOrder);
    fd.set("is_active", catActive ? "true" : "false");

    startCatTransition(async () => {
      const res = editingCat
        ? await updateStatementCategory(editingCat.id, fd)
        : await createStatementCategory(fd);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        editingCat ? "Kategori berhasil diperbarui" : "Kategori berhasil ditambahkan",
        "success",
      );
      setShowCatModal(false);
      onReload();
    });
  }

  function handleConfirmDeleteCategory() {
    if (!deletingCat) return;
    startDeleteTransition(async () => {
      const res = await deleteStatementCategory(deletingCat.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Kategori dihapus", "success");
      setDeletingCat(null);
      onReload();
    });
  }

  return (
    <div className="space-y-4">
      {loadError && (
        <ErrorState
          title="Pengaturan gagal dimuat"
          message={loadError}
          onRetry={onReload}
          retryText="Muat ulang"
        />
      )}

      {/* Profil TTD Default SPV */}
      <form
        onSubmit={handleSaveSpvProfile}
        className="card p-3 sm:p-4 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <PenLine size={17} />
              Tanda Tangan Default Supervisor (SPV)
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
              Tanda tangan ini dapat digunakan ulang dengan 1 klik saat
              menyetujui surat pernyataan. Tetap bisa menggambar ulang per surat.
            </p>
          </div>
          {spvProfile?.updated_at && (
            <span className="badge">
              Diperbarui {isoToWIBDisplay(spvProfile.updated_at)}
            </span>
          )}
        </div>

        <div className="max-w-md">
          <label className="label" htmlFor={`${baseId}-spv-name`}>
            Nama Penanda Tangan SPV
          </label>
          <input
            id={`${baseId}-spv-name`}
            type="text"
            className="input mt-1"
            maxLength={100}
            required
            value={signerName}
            onChange={(e) => setSignerName(e.target.value)}
            placeholder="Contoh: Budi Santoso"
          />
        </div>

        <div className="max-w-xl">
          <SignaturePad
            id={`${baseId}-spv-pad`}
            label="Tanda Tangan SPV"
            required
            initialPreview={spvProfile?.signature_data ?? null}
            helperText="Tinta otomatis digambar gelap di atas bidang putih agar tercetak tajam pada kertas A4."
            onChange={setSigData}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            className="btn-primary"
            disabled={sigPending || !sigData || !signerName.trim()}
          >
            {sigPending ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                Menyimpan...
              </>
            ) : (
              "Simpan Tanda Tangan Default"
            )}
          </button>
          {spvProfile && (
            <button
              type="button"
              className="btn-outline text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
              disabled={sigPending || deletePending}
              onClick={() => setConfirmDeleteSig(true)}
            >
              <Trash2 size={15} />
              Hapus TTD Tersimpan
            </button>
          )}
        </div>
      </form>

      {/* Master Kategori Berita Acara */}
      <div className="card p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Tag size={17} />
              Kategori Berita Acara
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
              Kelola kategori kondisi/status produk (mis. Expired, Rusak/Hama,
              Compliment) tanpa perlu mengubah kode.
            </p>
          </div>
          <button
            type="button"
            className="btn-primary text-xs sm:text-sm"
            onClick={openCreateCategory}
          >
            <Plus size={15} />
            Tambah Kategori
          </button>
        </div>

        {categories.length === 0 ? (
          <EmptyState
            embedded
            title="Belum ada kategori berita acara"
            description="Tambahkan kategori seperti Expired, Rusak / Hama, atau Compliment."
            action={
              <button
                type="button"
                className="btn-primary"
                onClick={openCreateCategory}
              >
                Tambah Kategori
              </button>
            }
          />
        ) : (
          <>
            {/* Mobile cards */}
            <div className="space-y-2 sm:hidden">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="rounded-xl bg-slate-50/90 p-3 space-y-2 dark:bg-slate-800/45"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-semibold text-sm">
                        <span
                          className="h-3 w-3 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                          aria-hidden
                        />
                        <span className="truncate">{cat.name}</span>
                      </div>
                      {cat.description && (
                        <p
                          className="text-xs mt-0.5"
                          style={{ color: "var(--muted)" }}
                        >
                          {cat.description}
                        </p>
                      )}
                    </div>
                    <span
                      className={
                        cat.is_active
                          ? "inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap text-emerald-700 dark:text-emerald-300"
                          : "inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
                      }
                      style={cat.is_active ? undefined : { color: "var(--muted)" }}
                    >
                      <span
                        className={
                          cat.is_active
                            ? "h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                            : "h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500"
                        }
                        aria-hidden
                      />
                      {cat.is_active ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: "var(--muted)" }}>
                      Urutan: {cat.sort_order}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        className="btn-outline h-8 px-2.5 text-xs"
                        aria-label={`Edit kategori ${cat.name}`}
                        onClick={() => openEditCategory(cat)}
                      >
                        <Pencil size={13} />
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn-outline h-8 px-2.5 text-xs text-red-600 dark:text-red-400"
                        aria-label={`Hapus kategori ${cat.name}`}
                        onClick={() => setDeletingCat(cat)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-auto sm:block">
              <table className="table">
                <thead>
                  <tr>
                    <th>Kategori</th>
                    <th>Deskripsi</th>
                    <th className="text-center">Urutan</th>
                    <th className="text-center">Status</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.map((cat) => (
                    <tr key={cat.id}>
                      <td>
                        <div className="flex items-center gap-2 font-semibold">
                          <span
                            className="h-3 w-3 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color }}
                            aria-hidden
                          />
                          <span>{cat.name}</span>
                        </div>
                      </td>
                      <td className="text-xs" style={{ color: "var(--muted)" }}>
                        {cat.description || "-"}
                      </td>
                      <td className="text-center tabular-nums">
                        {cat.sort_order}
                      </td>
                      <td className="text-center">
                        <span
                          className={
                            cat.is_active
                              ? "badge bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                              : "badge"
                          }
                        >
                          {cat.is_active ? "Aktif" : "Nonaktif"}
                        </span>
                      </td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            className="btn-outline h-8 px-2.5 text-xs"
                            aria-label={`Edit kategori ${cat.name}`}
                            onClick={() => openEditCategory(cat)}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn-outline h-8 px-2.5 text-xs text-red-600 dark:text-red-400"
                            aria-label={`Hapus kategori ${cat.name}`}
                            onClick={() => setDeletingCat(cat)}
                          >
                            <Trash2 size={13} />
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
      </div>

      {/* Modal Kategori */}
      {showCatModal && (
        <Modal
          open
          title={editingCat ? "Edit Kategori" : "Tambah Kategori Berita Acara"}
          onClose={() => {
            if (!catPending) setShowCatModal(false);
          }}
        >
          <form onSubmit={handleSubmitCategory} className="space-y-4">
            <div>
              <label className="label" htmlFor={`${baseId}-cat-name`}>
                Nama Kategori
              </label>
              <input
                id={`${baseId}-cat-name`}
                type="text"
                className="input mt-1"
                maxLength={80}
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Misal: Expired / Kedaluwarsa"
              />
            </div>

            <div>
              <label className="label" htmlFor={`${baseId}-cat-desc`}>
                Deskripsi (opsional)
              </label>
              <textarea
                id={`${baseId}-cat-desc`}
                className="input mt-1 min-h-[72px]"
                maxLength={200}
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Penjelasan singkat penggunaan kategori ini"
              />
            </div>

            <div>
              <label className="label" htmlFor={`${baseId}-cat-color`}>
                Warna Label
              </label>
              <div className="mt-1">
                <ColorPicker
                  id={`${baseId}-cat-color`}
                  value={catColor}
                  onChange={setCatColor}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 items-end">
              <div>
                <label className="label" htmlFor={`${baseId}-cat-order`}>
                  Urutan Tampil
                </label>
                <input
                  id={`${baseId}-cat-order`}
                  type="number"
                  min={0}
                  max={9999}
                  className="input mt-1"
                  value={catSortOrder}
                  onChange={(e) => setCatSortOrder(e.target.value)}
                />
              </div>
              {editingCat && (
                <label className="flex items-center gap-2 pb-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={catActive}
                    onChange={(e) => setCatActive(e.target.checked)}
                    className="h-4 w-4 rounded-lg"
                  />
                  <span>Kategori aktif</span>
                </label>
              )}
            </div>

            <div
              className="flex justify-end gap-2 border-t pt-3.5"
              style={{ borderColor: "var(--border)" }}
            >
              <button
                type="button"
                className="btn-outline"
                disabled={catPending}
                onClick={() => setShowCatModal(false)}
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn-primary"
                disabled={catPending}
              >
                {catPending ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Menyimpan...
                  </>
                ) : (
                  "Simpan"
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Konfirmasi Hapus TTD */}
      <ConfirmDialog
        open={confirmDeleteSig}
        title="Hapus Tanda Tangan Default?"
        message="Tanda tangan yang sudah menempel pada surat pernyataan sebelumnya tidak akan terhapus."
        confirmText="Hapus TTD"
        danger
        busy={deletePending}
        onClose={() => setConfirmDeleteSig(false)}
        onConfirm={handleConfirmDeleteSpv}
      />

      {/* Konfirmasi Hapus Kategori */}
      <ConfirmDialog
        open={Boolean(deletingCat)}
        title="Hapus Kategori?"
        message={`Kategori "${deletingCat?.name ?? ""}" akan dihapus. Surat lama yang memakai kategori ini akan berubah menjadi Tanpa Kategori.`}
        confirmText="Hapus"
        danger
        busy={deletePending}
        onClose={() => setDeletingCat(null)}
        onConfirm={handleConfirmDeleteCategory}
      />
    </div>
  );
}
