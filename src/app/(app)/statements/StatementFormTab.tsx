/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Camera,
  CheckCircle2,
  FileSignature,
  Loader2,
  Minus,
  Plus,
  Printer,
  Trash2,
  X,
} from "lucide-react";
import { Combobox } from "@/components/ui/Combobox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SignaturePad } from "@/components/ui/SignaturePad";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay, todayWIBKey } from "@/lib/date";
import {
  clearDraft,
  isStatementDraftMeaningful,
  loadDraft,
  saveDraft,
} from "@/lib/formDraft";
import {
  isGoogleReviewCategoryName,
  type GoogleReviewSnapshot,
} from "@/lib/googleReview";
import { compressEvidenceImage } from "@/lib/imageCompress";
import { cn } from "@/lib/utils";
import { createProductStatement } from "./actions";
import {
  GoogleReviewInputSection,
  type GoogleReviewDuplicate,
} from "./GoogleReviewSection";
import {
  MAX_STATEMENT_PHOTOS,
  defaultDivisionForOutlet,
  formatFileSize,
  normalizeNameKey,
  resolveMatchedCashierId,
  type StatementCashierSuggestion,
  type StatementCategory,
  type StatementOutletOption,
  type StatementProductOption,
} from "./statementData";

type DraftItem = {
  key: string;
  mode: "master" | "manual";
  product_variant_id: string;
  product_name: string;
  qty: number;
};

type PendingPhoto = {
  key: string;
  file: File;
  previewUrl: string;
  caption: string;
};

const STATEMENT_DRAFT_KEY = "rajaklana_draft_statement_v1";
const STATEMENT_DRAFT_VERSION = 1;

type SavedStatementDraft = {
  outletId: string;
  statementDate: string;
  cashierId: string | null;
  cashierName: string;
  division: string;
  divisionEdited: boolean;
  categoryId: string;
  description: string;
  googleReviewUrl: string;
  googleReviewSnapshot: GoogleReviewSnapshot | null;
  items: DraftItem[];
};

function makeDraftItem(initialMode: "master" | "manual" = "master"): DraftItem {
  return {
    key: `item-${crypto.randomUUID()}`,
    mode: initialMode,
    product_variant_id: "",
    product_name: "",
    qty: 1,
  };
}

export function StatementFormTab({
  role,
  myOutletId,
  outlets,
  categories,
  products,
  cashierSuggestions,
  onGoToList,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: StatementOutletOption[];
  categories: StatementCategory[];
  products: StatementProductOption[];
  cashierSuggestions: StatementCashierSuggestion[];
  onGoToList: () => void;
}) {
  const router = useRouter();
  const baseId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [submitPending, startSubmit] = useTransition();
  const [compressing, setCompressing] = useState(false);

  const initialOutletId =
    role === "kasir" ? myOutletId ?? "" : outlets[0]?.id ?? "";
  const activeCategories = useMemo(
    () => categories.filter((c) => c.is_active),
    [categories],
  );
  const productOptions = useMemo(
    () => products.map((p) => ({ value: p.id, label: p.name })),
    [products],
  );

  const [outletId, setOutletId] = useState(initialOutletId);
  const [statementDate, setStatementDate] = useState(() => todayWIBKey());
  const [cashierId, setCashierId] = useState<string | null>(null);
  const [cashierName, setCashierName] = useState("");
  const [division, setDivision] = useState(() =>
    defaultDivisionForOutlet(
      outlets.find((o) => o.id === initialOutletId)?.name,
    ),
  );
  const [divisionEdited, setDivisionEdited] = useState(false);
  const [categoryId, setCategoryId] = useState(activeCategories[0]?.id ?? "");
  const [description, setDescription] = useState("");
  const [googleReviewUrl, setGoogleReviewUrl] = useState("");
  const [googleReviewSnapshot, setGoogleReviewSnapshot] =
    useState<GoogleReviewSnapshot | null>(null);
  const [googleReviewDuplicate, setGoogleReviewDuplicate] =
    useState<GoogleReviewDuplicate | null>(null);
  const [items, setItems] = useState<DraftItem[]>(() => [
    makeDraftItem(products.length > 0 ? "master" : "manual"),
  ]);
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([]);
  const [cashierSignature, setCashierSignature] = useState<string | null>(null);
  const [sigResetKey, setSigResetKey] = useState(0);

  const [createdResult, setCreatedResult] = useState<{
    id: string;
    statementNumber: string;
    photoWarning?: string;
  } | null>(null);
  const [restorableDraft, setRestorableDraft] = useState<{
    data: SavedStatementDraft;
    savedAt: number;
  } | null>(null);
  const [draftChecked, setDraftChecked] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const hasMeaningfulText = useMemo(
    () =>
      isStatementDraftMeaningful({
        cashierName,
        description,
        googleReviewUrl,
        items,
      }),
    [cashierName, description, googleReviewUrl, items],
  );
  const isDirty =
    hasMeaningfulText ||
    Boolean(cashierSignature) ||
    pendingPhotos.length > 0;

  useEffect(() => {
    const loaded = loadDraft<SavedStatementDraft>(
      STATEMENT_DRAFT_KEY,
      STATEMENT_DRAFT_VERSION,
    );
    if (loaded?.data && isStatementDraftMeaningful(loaded.data)) {
      setRestorableDraft(loaded);
    }
    setDraftChecked(true);
  }, []);

  useEffect(() => {
    if (!draftChecked || restorableDraft || createdResult) return;
    if (!hasMeaningfulText) return;
    const timer = window.setTimeout(() => {
      saveDraft<SavedStatementDraft>(
        STATEMENT_DRAFT_KEY,
        STATEMENT_DRAFT_VERSION,
        {
          outletId,
          statementDate,
          cashierId,
          cashierName,
          division,
          divisionEdited,
          categoryId,
          description,
          googleReviewUrl,
          googleReviewSnapshot,
          items,
        },
      );
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    draftChecked,
    restorableDraft,
    createdResult,
    hasMeaningfulText,
    outletId,
    statementDate,
    cashierId,
    cashierName,
    division,
    divisionEdited,
    categoryId,
    description,
    googleReviewUrl,
    googleReviewSnapshot,
    items,
  ]);

  useEffect(() => {
    if (!isDirty || createdResult) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty, createdResult]);

  function restoreStatementDraft() {
    if (!restorableDraft) return;
    const d = restorableDraft.data;
    if (role !== "kasir" && d.outletId) setOutletId(d.outletId);
    if (d.statementDate) setStatementDate(d.statementDate);
    setCashierId(d.cashierId ?? null);
    setCashierName(d.cashierName ?? "");
    if (d.division) setDivision(d.division);
    setDivisionEdited(Boolean(d.divisionEdited));
    if (d.categoryId) setCategoryId(d.categoryId);
    setDescription(d.description ?? "");
    setGoogleReviewUrl(d.googleReviewUrl ?? "");
    setGoogleReviewSnapshot(d.googleReviewSnapshot ?? null);
    setGoogleReviewDuplicate(null);
    if (Array.isArray(d.items) && d.items.length > 0) {
      setItems(
        d.items.map((row) => ({
          key: row.key || `item-${crypto.randomUUID()}`,
          mode: row.mode === "manual" ? "manual" : "master",
          product_variant_id: row.product_variant_id ?? "",
          product_name: row.product_name ?? "",
          qty: Number(row.qty) >= 1 ? Math.trunc(Number(row.qty)) : 1,
        })),
      );
    }
    setRestorableDraft(null);
    toast("Draft surat dipulihkan (foto & tanda tangan perlu dilengkapi ulang)", "info");
  }

  function discardStatementDraft() {
    clearDraft(STATEMENT_DRAFT_KEY);
    setRestorableDraft(null);
  }

  useEffect(() => {
    if (!divisionEdited) {
      const outletName = outlets.find((o) => o.id === outletId)?.name;
      setDivision(defaultDivisionForOutlet(outletName));
    }
  }, [outletId, outlets, divisionEdited]);

  // Bersihkan object URL saat unmount
  useEffect(() => {
    return () => {
      for (const p of pendingPhotos) {
        URL.revokeObjectURL(p.previewUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const outletSuggestions = useMemo(
    () => cashierSuggestions.filter((c) => !outletId || c.outlet_id === outletId),
    [cashierSuggestions, outletId],
  );
  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === categoryId) ?? null,
    [categories, categoryId],
  );
  const showGoogleReviewSection =
    isGoogleReviewCategoryName(selectedCategory?.name) ||
    Boolean(googleReviewUrl.trim());

  function updateItem(key: string, patch: Partial<DraftItem>) {
    setItems((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function addItemRow() {
    setItems((prev) => [
      ...prev,
      makeDraftItem(products.length > 0 ? "master" : "manual"),
    ]);
  }

  function removeItemRow(key: string) {
    setItems((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (selected.length === 0) return;

    const remaining = MAX_STATEMENT_PHOTOS - pendingPhotos.length;
    if (remaining <= 0) {
      toast(`Maksimal ${MAX_STATEMENT_PHOTOS} foto bukti per surat`, "error");
      return;
    }

    const toProcess = selected.slice(0, remaining);
    if (selected.length > remaining) {
      toast(
        `Hanya ${remaining} foto pertama yang ditambahkan (batas ${MAX_STATEMENT_PHOTOS} foto)`,
        "info",
      );
    }

    setCompressing(true);
    try {
      const added: PendingPhoto[] = [];
      for (const rawFile of toProcess) {
        try {
          const compressed = await compressEvidenceImage(rawFile);
          added.push({
            key: `photo-${crypto.randomUUID()}`,
            file: compressed,
            previewUrl: URL.createObjectURL(compressed),
            caption: "",
          });
        } catch (err: unknown) {
          toast(
            err instanceof Error
              ? err.message
              : `Gagal memproses "${rawFile.name}"`,
            "error",
          );
        }
      }
      if (added.length > 0) {
        setPendingPhotos((prev) => [...prev, ...added]);
      }
    } finally {
      setCompressing(false);
    }
  }

  function removePhoto(key: string) {
    setPendingPhotos((prev) => {
      const target = prev.find((p) => p.key === key);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.key !== key);
    });
  }

  function resetFormForNew() {
    clearDraft(STATEMENT_DRAFT_KEY);
    setRestorableDraft(null);
    for (const p of pendingPhotos) {
      URL.revokeObjectURL(p.previewUrl);
    }
    setPendingPhotos([]);
    setStatementDate(todayWIBKey());
    setCashierId(null);
    setCashierName("");
    setDivisionEdited(false);
    const outletName = outlets.find((o) => o.id === outletId)?.name;
    setDivision(defaultDivisionForOutlet(outletName));
    setDescription("");
    setGoogleReviewUrl("");
    setGoogleReviewSnapshot(null);
    setGoogleReviewDuplicate(null);
    setItems([makeDraftItem(products.length > 0 ? "master" : "manual")]);
    setCashierSignature(null);
    setSigResetKey((k) => k + 1);
    setCreatedResult(null);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!outletId) {
      toast("Outlet wajib dipilih", "error");
      return;
    }

    const cleanItems = items.map((row) => ({
      product_variant_id:
        row.mode === "master" && row.product_variant_id
          ? row.product_variant_id
          : null,
      product_name: row.product_name.trim(),
      qty: Math.max(1, Math.trunc(Number(row.qty) || 1)),
    }));

    if (cleanItems.some((row) => !row.product_name)) {
      toast("Lengkapi nama produk pada semua baris item", "error");
      return;
    }

    if (!cashierSignature) {
      toast("Tanda tangan kasir wajib digoreskan terlebih dahulu", "error");
      return;
    }

    if (googleReviewUrl.trim() && googleReviewDuplicate) {
      toast(
        `Link Google Review sudah dipakai pada ${googleReviewDuplicate.statementNumber}`,
        "error",
      );
      return;
    }

    startSubmit(async () => {
      const cleanReviewUrl = googleReviewUrl.trim();
      const res = await createProductStatement({
        outlet_id: outletId,
        statement_date: statementDate,
        cashier_id: cashierId,
        cashier_name: cashierName,
        division,
        category_id: categoryId || null,
        description,
        items: cleanItems,
        cashier_signature_data: cashierSignature,
        google_review_url: cleanReviewUrl || null,
        google_review_snapshot: cleanReviewUrl ? googleReviewSnapshot : null,
      });

      if (res?.error || !res?.id) {
        toast(res?.error ?? "Gagal menyimpan surat pernyataan", "error");
        return;
      }

      let photoWarning: string | undefined;
      if (pendingPhotos.length > 0) {
        try {
          const fd = new FormData();
          fd.set("statement_id", res.id);
          for (const photo of pendingPhotos) {
            fd.append("files", photo.file);
            fd.append("captions", photo.caption.trim());
          }
          const uploadRes = await fetch("/api/product-statements/evidence", {
            method: "POST",
            body: fd,
          });
          if (!uploadRes.ok) {
            const payload = await uploadRes.json().catch(() => ({}));
            photoWarning =
              payload?.error ??
              "Foto bukti gagal diunggah. Anda bisa menambahkannya melalui tombol Edit.";
            toast(photoWarning!, "error");
          }
        } catch {
          photoWarning =
            "Koneksi gagal saat mengunggah foto bukti. Surat tetap tersimpan.";
          toast(photoWarning, "error");
        }
      }

      toast(
        photoWarning
          ? `Surat ${res.statementNumber} tersimpan (tanpa foto bukti)`
          : `Surat pernyataan ${res.statementNumber} berhasil dibuat`,
        photoWarning ? "info" : "success",
      );

      clearDraft(STATEMENT_DRAFT_KEY);
      setRestorableDraft(null);
      setCreatedResult({
        id: res.id,
        statementNumber: res.statementNumber,
        photoWarning,
      });
      router.refresh();
    });
  }

  if (createdResult) {
    return (
      <div className="card p-5 sm:p-6 space-y-4 max-w-2xl">
        <div className="flex items-start gap-3">
          <CheckCircle2
            size={28}
            className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
          />
          <div className="space-y-1">
            <h2 className="text-lg font-bold">
              Surat Pernyataan Berhasil Dibuat
            </h2>
            <p className="text-sm" style={{ color: "var(--muted)" }}>
              Nomor Berita Acara:{" "}
              <strong className="font-mono text-[color:var(--fg)]">
                {createdResult.statementNumber}
              </strong>
            </p>
            <p className="text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
              Status saat ini <strong>Menunggu SPV</strong>. Surat dapat langsung
              dicetak (kolom SPV otomatis kosong untuk tanda tangan basah) atau
              menunggu persetujuan digital SPV.
            </p>
            {createdResult.photoWarning && (
              <p className="text-xs text-amber-700 dark:text-amber-300 pt-1">
                {createdResult.photoWarning}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-2">
          <Link
            href={`/statements/${createdResult.id}/print`}
            prefetch={false}
            className="btn-primary"
          >
            <Printer size={16} />
            Cetak / Simpan PDF
          </Link>
          <button
            type="button"
            className="btn-outline"
            onClick={onGoToList}
          >
            Lihat di Daftar &amp; Approval
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={resetFormForNew}
          >
            <Plus size={16} />
            Buat Surat Baru Lagi
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="card p-3 sm:p-5 space-y-5 max-w-3xl">
      {restorableDraft && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs sm:text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <span>
            Ditemukan draft surat tersimpan (
            {isoToWIBDisplay(new Date(restorableDraft.savedAt).toISOString())}{" "}
            WIB). Pulihkan draft?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-outline h-8 px-2.5 text-xs"
              onClick={discardStatementDraft}
            >
              Hapus Draft
            </button>
            <button
              type="button"
              className="btn-primary h-8 px-2.5 text-xs"
              onClick={restoreStatementDraft}
            >
              Pulihkan Draft
            </button>
          </div>
        </div>
      )}
      <div>
        <h2 className="text-base font-bold flex items-center gap-2">
          <FileSignature size={18} />
          Form Surat Pernyataan Produk
        </h2>
        <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
          Format isian disesuaikan dengan surat fisik{" "}
          <strong>SURAT PERNYATAAN PRODUK</strong> agar siap dicetak A4.
        </p>
      </div>

      {role === "kasir" && !myOutletId && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
          Akun kasir Anda belum terhubung ke outlet mana pun. Hubungi Super
          Admin terlebih dahulu.
        </div>
      )}

      {/* Identitas Surat */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {role === "super_admin" && (
          <div>
            <label className="label" htmlFor={`${baseId}-outlet`}>
              Outlet
            </label>
            <select
              id={`${baseId}-outlet`}
              className="input mt-1"
              value={outletId}
              onChange={(e) => {
                const nextOutletId = e.target.value;
                setOutletId(nextOutletId);
                setCashierId(
                  resolveMatchedCashierId(
                    cashierName,
                    nextOutletId,
                    cashierSuggestions,
                  ),
                );
              }}
              required
            >
              <option value="">-- pilih outlet --</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="min-w-0">
          <label className="label" htmlFor={`${baseId}-date`}>
            Tanggal Surat
          </label>
          <input
            id={`${baseId}-date`}
            type="date"
            className="input mt-1"
            value={statementDate}
            onChange={(e) => setStatementDate(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="label" htmlFor={`${baseId}-cashier-name`}>
            Nama Kasir (Yang Mengajukan)
          </label>
          <input
            id={`${baseId}-cashier-name`}
            type="text"
            className="input mt-1"
            maxLength={100}
            required
            value={cashierName}
            onChange={(e) => {
              const nextName = e.target.value;
              setCashierName(nextName);
              setCashierId(
                resolveMatchedCashierId(nextName, outletId, cashierSuggestions),
              );
            }}
            placeholder="Contoh: Arkan Star Boy"
          />
          {outletSuggestions.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {outletSuggestions.map((s) => {
                const active =
                  cashierId === s.id ||
                  normalizeNameKey(cashierName) === normalizeNameKey(s.name);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setCashierName(s.name);
                      setCashierId(s.id);
                    }}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] font-medium transition",
                      active
                        ? "border-red-600 bg-red-50 text-red-700 dark:border-red-500 dark:bg-red-950/40 dark:text-red-300"
                        : "hover:bg-[var(--hover)] text-[color:var(--muted)]",
                    )}
                    style={{
                      borderColor: active ? undefined : "var(--border)",
                    }}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <label className="label" htmlFor={`${baseId}-division`}>
            Divisi
          </label>
          <input
            id={`${baseId}-division`}
            type="text"
            className="input mt-1"
            maxLength={100}
            required
            value={division}
            onChange={(e) => {
              setDivisionEdited(true);
              setDivision(e.target.value);
            }}
            placeholder="Contoh: Kasir Pahlawan"
          />
        </div>

        <div className={cn(role === "super_admin" ? "sm:col-span-2" : "")}>
          <label className="label" htmlFor={`${baseId}-category`}>
            Kategori Kejadian
          </label>
          <select
            id={`${baseId}-category`}
            className="input mt-1"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">-- tanpa kategori --</option>
            {activeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {showGoogleReviewSection && (
        <GoogleReviewInputSection
          idPrefix={baseId}
          url={googleReviewUrl}
          snapshot={googleReviewSnapshot}
          onUrlChange={setGoogleReviewUrl}
          onSnapshotChange={setGoogleReviewSnapshot}
          onDuplicateChange={setGoogleReviewDuplicate}
        />
      )}

      {/* Multi-produk */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="label">Daftar Produk</span>
          <button
            type="button"
            className="btn-outline h-8 px-2.5 text-xs"
            onClick={addItemRow}
          >
            <Plus size={14} />
            Tambah Produk
          </button>
        </div>

        <div className="space-y-2.5">
          {items.map((item, idx) => (
            <div
              key={item.key}
              className="rounded-lg border p-3 space-y-2.5"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--bg)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                    Produk #{idx + 1}
                  </span>
                  <div
                    className="inline-flex rounded border p-0.5 text-[11px]"
                    style={{
                      borderColor: "var(--border)",
                      backgroundColor: "var(--card)",
                    }}
                  >
                    <button
                      type="button"
                      className={cn(
                        "rounded px-2 py-0.5 font-medium transition",
                        item.mode === "master"
                          ? "bg-brand text-white"
                          : "text-[color:var(--muted)]",
                      )}
                      disabled={products.length === 0}
                      onClick={() =>
                        updateItem(item.key, {
                          mode: "master",
                          product_variant_id: "",
                          product_name: "",
                        })
                      }
                    >
                      Master Produk
                    </button>
                    <button
                      type="button"
                      className={cn(
                        "rounded px-2 py-0.5 font-medium transition",
                        item.mode === "manual"
                          ? "bg-brand text-white"
                          : "text-[color:var(--muted)]",
                      )}
                      onClick={() =>
                        updateItem(item.key, {
                          mode: "manual",
                          product_variant_id: "",
                        })
                      }
                    >
                      Ketik Manual
                    </button>
                  </div>
                </div>
                {items.length > 1 && (
                  <button
                    type="button"
                    className="btn-ghost h-7 px-2 text-xs text-red-600 dark:text-red-400"
                    aria-label={`Hapus produk ${idx + 1}`}
                    onClick={() => removeItemRow(item.key)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_140px]">
                <div>
                  <label
                    className="sr-only"
                    htmlFor={`${baseId}-product-${item.key}`}
                  >
                    Nama Produk {idx + 1}
                  </label>
                  {item.mode === "master" ? (
                    <Combobox
                      id={`${baseId}-product-${item.key}`}
                      options={productOptions}
                      value={item.product_variant_id}
                      placeholder="-- cari & pilih produk --"
                      clearable
                      onChange={(val) => {
                        const found = products.find((p) => p.id === val);
                        updateItem(item.key, {
                          product_variant_id: val,
                          product_name: found?.name ?? "",
                        });
                      }}
                    />
                  ) : (
                    <input
                      id={`${baseId}-product-${item.key}`}
                      type="text"
                      className="input"
                      maxLength={150}
                      placeholder="Contoh: Ayam Pedas isi 8"
                      value={item.product_name}
                      onChange={(e) =>
                        updateItem(item.key, { product_name: e.target.value })
                      }
                      required
                    />
                  )}
                </div>

                <div>
                  <label
                    className="sr-only"
                    htmlFor={`${baseId}-qty-${item.key}`}
                  >
                    Jumlah Produk {idx + 1}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      className="btn-outline h-10 w-9 p-0 shrink-0"
                      aria-label={`Kurangi qty produk ${idx + 1}`}
                      onClick={() =>
                        updateItem(item.key, { qty: Math.max(1, item.qty - 1) })
                      }
                    >
                      <Minus size={14} />
                    </button>
                    <input
                      id={`${baseId}-qty-${item.key}`}
                      type="number"
                      min={1}
                      max={9999}
                      className="input text-center font-semibold tabular-nums px-1"
                      value={item.qty}
                      onChange={(e) => {
                        const v = Math.trunc(Number(e.target.value));
                        updateItem(item.key, {
                          qty: Number.isFinite(v) && v >= 1 ? Math.min(9999, v) : 1,
                        });
                      }}
                      required
                    />
                    <button
                      type="button"
                      className="btn-outline h-10 w-9 p-0 shrink-0"
                      aria-label={`Tambah qty produk ${idx + 1}`}
                      onClick={() =>
                        updateItem(item.key, {
                          qty: Math.min(9999, item.qty + 1),
                        })
                      }
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Keterangan */}
      <div>
        <label className="label" htmlFor={`${baseId}-desc`}>
          Keterangan
        </label>
        <textarea
          id={`${baseId}-desc`}
          className="input mt-1 min-h-[110px]"
          maxLength={2000}
          required
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Contoh: Produk expired sejak tanggal ..., atau kemasan rusak dimakan tikus di rak display, atau Compliment google maps review."
        />
      </div>

      {/* Foto Bukti (Opsional) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="label">Foto Bukti (opsional)</span>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Maksimal {MAX_STATEMENT_PHOTOS} foto (JPG/PNG/WebP), otomatis
              dikompres di perangkat sebelum dikirim.
            </p>
          </div>
          <input
            ref={fileInputRef}
            id={`${baseId}-photo-input`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="btn-outline h-9 px-3 text-xs sm:text-sm"
            disabled={compressing || pendingPhotos.length >= MAX_STATEMENT_PHOTOS}
            onClick={() => fileInputRef.current?.click()}
          >
            {compressing ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                Mengompres...
              </>
            ) : (
              <>
                <Camera size={15} />
                Tambah Foto ({pendingPhotos.length}/{MAX_STATEMENT_PHOTOS})
              </>
            )}
          </button>
        </div>

        {pendingPhotos.length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {pendingPhotos.map((photo, idx) => (
              <div
                key={photo.key}
                className="rounded-lg border overflow-hidden"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "var(--bg)",
                }}
              >
                <div className="relative h-32 bg-slate-100 dark:bg-slate-900">
                  <img
                    src={photo.previewUrl}
                    alt={`Preview bukti ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                    aria-label={`Hapus foto ${idx + 1}`}
                    onClick={() => removePhoto(photo.key)}
                  >
                    <X size={14} />
                  </button>
                  <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">
                    {formatFileSize(photo.file.size)}
                  </span>
                </div>
                <div className="p-2">
                  <label className="sr-only" htmlFor={`${baseId}-cap-${photo.key}`}>
                    Keterangan foto {idx + 1}
                  </label>
                  <input
                    id={`${baseId}-cap-${photo.key}`}
                    type="text"
                    className="input h-8 text-xs"
                    maxLength={200}
                    placeholder="Caption singkat (opsional)"
                    value={photo.caption}
                    onChange={(e) =>
                      setPendingPhotos((prev) =>
                        prev.map((p) =>
                          p.key === photo.key
                            ? { ...p, caption: e.target.value }
                            : p,
                        ),
                      )
                    }
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tanda Tangan Kasir */}
      <SignaturePad
        key={sigResetKey}
        id={`${baseId}-cashier-sig`}
        label="Tanda Tangan Kasir (Yang Mengajukan)"
        required
        helperText="Langsung tanda tangan menggunakan jari di HP/tablet atau mouse di komputer."
        onChange={setCashierSignature}
      />

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          type="button"
          className="btn-outline"
          disabled={submitPending}
          onClick={() => {
            if (isDirty) {
              setConfirmLeave(true);
            } else {
              onGoToList();
            }
          }}
        >
          Lihat Daftar
        </button>
        <button
          type="submit"
          className="btn-primary w-full sm:w-auto"
          disabled={
            submitPending ||
            compressing ||
            !outletId ||
            Boolean(googleReviewUrl.trim() && googleReviewDuplicate)
          }
        >
          {submitPending ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Menyimpan Surat...
            </>
          ) : (
            "Simpan Surat Pernyataan"
          )}
        </button>
      </div>

      <ConfirmDialog
        open={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        onConfirm={() => {
          setConfirmLeave(false);
          onGoToList();
        }}
        title="Tinggalkan form ini?"
        message="Draft teks Anda sudah tersimpan sementara di perangkat ini, namun foto bukti dan goresan tanda tangan belum tersimpan."
        confirmText="Lihat Daftar"
        cancelText="Tetap di Form"
        danger={false}
      />
    </form>
  );
}
