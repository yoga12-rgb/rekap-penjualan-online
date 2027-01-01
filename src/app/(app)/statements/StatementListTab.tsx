/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ExternalLink,
  Eye,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { Combobox } from "@/components/ui/Combobox";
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
import { SignaturePad } from "@/components/ui/SignaturePad";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay } from "@/lib/date";
import {
  isAllowedGoogleReviewUrl,
  isGoogleReviewCategoryName,
  type GoogleReviewSnapshot,
} from "@/lib/googleReview";
import { compressEvidenceImage } from "@/lib/imageCompress";
import { cn, formatIDR } from "@/lib/utils";
import {
  approveProductStatement,
  deleteProductStatement,
  deleteStatementPhoto,
  previewStatementStockDisposalAction,
  rejectProductStatement,
  reopenProductStatement,
  updateProductStatement,
  type StatementDisposalPreview,
} from "./actions";
import {
  GoogleReviewCard,
  GoogleReviewInputSection,
  type GoogleReviewDuplicate,
} from "./GoogleReviewSection";
import {
  DISPOSAL_MOVEMENT_LABELS,
  MAX_STATEMENT_PHOTOS,
  calculateItemsTotalHpp,
  calculateItemsTotalQty,
  formatFileSize,
  formatLongDateID,
  formatStatementProductLine,
  hasActiveStatementFilter,
  normalizeNameKey,
  resolveMatchedCashierId,
  statementEvidenceUrl,
  statementSignaturesUrl,
  statusMeta,
  type ProductStatement,
  type SpvSignatureProfile,
  type StatementCashierSuggestion,
  type StatementCategory,
  type StatementDatePreset,
  type StatementFilter,
  type StatementOutletOption,
  type StatementPhoto,
  type StatementProductOption,
  type StatementSignatures,
} from "./statementData";

const MAX_SIGNATURE_CACHE_ENTRIES = 50;
const SIGNATURE_CACHE = new Map<string, StatementSignatures>();

function setCachedSignatures(key: string, value: StatementSignatures) {
  if (SIGNATURE_CACHE.has(key)) {
    SIGNATURE_CACHE.delete(key);
  } else if (SIGNATURE_CACHE.size >= MAX_SIGNATURE_CACHE_ENTRIES) {
    const oldestKey = SIGNATURE_CACHE.keys().next().value;
    if (oldestKey !== undefined) {
      SIGNATURE_CACHE.delete(oldestKey);
    }
  }
  SIGNATURE_CACHE.set(key, value);
}

function useStatementSignatures(statement: ProductStatement) {
  const inlineCashier =
    typeof statement.cashier_signature_data === "string"
      ? statement.cashier_signature_data
      : null;
  const inlineSignatures: StatementSignatures | null = inlineCashier
    ? {
        cashier_signature_data: inlineCashier,
        spv_signature_data: statement.spv_signature_data ?? null,
      }
    : null;

  const cacheKey = `${statement.id}:${statement.updated_at}`;
  const [reloadNonce, setReloadNonce] = useState(0);
  const [state, setState] = useState<{
    key: string;
    signatures: StatementSignatures | null;
    loading: boolean;
    error: string | null;
  }>(() => {
    if (inlineSignatures) {
      return {
        key: cacheKey,
        signatures: inlineSignatures,
        loading: false,
        error: null,
      };
    }
    const cached = SIGNATURE_CACHE.get(cacheKey);
    if (cached) {
      return {
        key: cacheKey,
        signatures: cached,
        loading: false,
        error: null,
      };
    }
    return { key: cacheKey, signatures: null, loading: true, error: null };
  });

  useEffect(() => {
    if (inlineCashier) {
      return;
    }
    const cached = SIGNATURE_CACHE.get(cacheKey);
    if (cached && reloadNonce === 0) {
      setState({
        key: cacheKey,
        signatures: cached,
        loading: false,
        error: null,
      });
      return;
    }

    const controller = new AbortController();
    setState((prev) => ({
      key: cacheKey,
      signatures: prev.key === cacheKey ? prev.signatures : null,
      loading: true,
      error: null,
    }));

    fetch(statementSignaturesUrl(statement.id, statement.updated_at), {
      signal: controller.signal,
    })
      .then(async (res) => {
        const payload = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            (payload && typeof payload.error === "string" && payload.error) ||
              "Gagal memuat tanda tangan",
          );
        }
        const sigs: StatementSignatures = {
          cashier_signature_data:
            typeof payload?.cashier_signature_data === "string"
              ? payload.cashier_signature_data
              : null,
          spv_signature_data:
            typeof payload?.spv_signature_data === "string"
              ? payload.spv_signature_data
              : null,
        };
        setCachedSignatures(cacheKey, sigs);
        if (!controller.signal.aborted) {
          setState({
            key: cacheKey,
            signatures: sigs,
            loading: false,
            error: null,
          });
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          key: cacheKey,
          signatures: null,
          loading: false,
          error:
            err instanceof Error ? err.message : "Gagal memuat tanda tangan",
        });
      });

    return () => controller.abort();
  }, [cacheKey, inlineCashier, reloadNonce, statement.id, statement.updated_at]);

  if (inlineSignatures) {
    return {
      signatures: inlineSignatures,
      loading: false,
      error: null,
      retry: () => {},
    };
  }

  if (state.key !== cacheKey) {
    const cached = SIGNATURE_CACHE.get(cacheKey);
    if (cached) {
      return {
        signatures: cached,
        loading: false,
        error: null,
        retry: () => setReloadNonce((n) => n + 1),
      };
    }
    return {
      signatures: null,
      loading: true,
      error: null,
      retry: () => setReloadNonce((n) => n + 1),
    };
  }

  return {
    signatures: state.signatures,
    loading: state.loading,
    error: state.error,
    retry: () => setReloadNonce((n) => n + 1),
  };
}

type EditItem = {
  key: string;
  mode: "master" | "manual";
  product_variant_id: string;
  product_name: string;
  qty: number;
};

type NewPhoto = {
  key: string;
  file: File;
  previewUrl: string;
  caption: string;
};

export function StatementListTab({
  role,
  userFullName,
  outlets,
  categories,
  products,
  cashierSuggestions,
  spvProfile,
  statements,
  pendingCount,
  loadError,
  filter,
  draftFilter,
  filterPending,
  onDraftChange,
  onApplyFilter,
  onApplyPatch,
  onResetFilter,
  onQuickFilterPending,
  onSelectPreset,
  isPresetActive,
  onReload,
  onGoToInput,
}: {
  role: "super_admin" | "kasir";
  userFullName: string;
  outlets: StatementOutletOption[];
  categories: StatementCategory[];
  products: StatementProductOption[];
  cashierSuggestions: StatementCashierSuggestion[];
  spvProfile: SpvSignatureProfile | null;
  statements: ProductStatement[];
  pendingCount: number;
  loadError: string | null;
  filter: StatementFilter;
  draftFilter: StatementFilter;
  filterPending: boolean;
  onDraftChange: (
    key: "from" | "to" | "outlet" | "category" | "status",
    value: string,
  ) => void;
  onApplyFilter: () => void;
  onApplyPatch: (patch: Partial<StatementFilter>) => void;
  onResetFilter: () => void;
  onQuickFilterPending: () => void;
  onSelectPreset: (preset: StatementDatePreset) => void;
  isPresetActive: (preset: StatementDatePreset) => boolean;
  onReload: () => void;
  onGoToInput: () => void;
}) {
  const baseId = useId();
  const isAdmin = role === "super_admin";
  const [searchQuery, setSearchQuery] = useState("");

  // Active modals
  const [detailStatement, setDetailStatement] = useState<ProductStatement | null>(
    null,
  );
  const [editingStatement, setEditingStatement] = useState<ProductStatement | null>(
    null,
  );
  const [deletingStatement, setDeletingStatement] =
    useState<ProductStatement | null>(null);
  const [deletingPhoto, setDeletingPhoto] = useState<StatementPhoto | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<StatementPhoto | null>(null);

  const [actionPending, startAction] = useTransition();

  // Keep open detail statement synced with refreshed props
  useEffect(() => {
    if (detailStatement) {
      const updated = statements.find((s) => s.id === detailStatement.id);
      if (updated) setDetailStatement(updated);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statements]);

  const filteredStatements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return statements;
    return statements.filter((s) => {
      const itemsText = (s.product_statement_items ?? [])
        .map((it) => it.product_name)
        .join(" ");
      const hay = [
        s.statement_number,
        s.cashier_name,
        s.division,
        s.outlets?.name ?? "",
        s.product_statement_categories?.name ?? "",
        s.description,
        s.google_review_snapshot?.reviewer_name ?? "",
        s.google_review_snapshot?.comment ?? "",
        itemsText,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [statements, searchQuery]);

  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet ||
    draftFilter.category !== filter.category ||
    draftFilter.status !== filter.status;
  const showReset = hasActiveStatementFilter(filter) || hasDraftChanges;
  const activeExtraFilterCount = [
    Boolean(filter.outlet),
    Boolean(filter.category),
    Boolean(filter.status),
    Boolean(searchQuery.trim()),
  ].filter(Boolean).length;

  function canMutate(s: ProductStatement): boolean {
    return isAdmin || s.status === "pending_spv";
  }

  function handleConfirmDeleteStatement() {
    if (!deletingStatement) return;
    startAction(async () => {
      const res = await deleteProductStatement(deletingStatement.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Surat pernyataan dihapus", "success");
      if (detailStatement?.id === deletingStatement.id) {
        setDetailStatement(null);
      }
      setDeletingStatement(null);
      onReload();
    });
  }

  function handleConfirmDeletePhoto() {
    if (!deletingPhoto) return;
    startAction(async () => {
      const res = await deleteStatementPhoto(deletingPhoto.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Foto bukti dihapus", "success");
      setDeletingPhoto(null);
      onReload();
    });
  }

  return (
    <div className="space-y-4">
      {/* Banner Pending SPV untuk Admin */}
      {isAdmin && pendingCount > 0 && filter.status !== "pending_spv" && (
        <div className="rounded-xl bg-amber-50/90 p-3 text-xs sm:text-sm text-amber-900 dark:bg-amber-950/35 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="shrink-0" />
            <span>
              Terdapat <strong>{pendingCount}</strong> surat pernyataan menunggu
              tanda tangan / persetujuan SPV.
            </span>
          </div>
          <button
            type="button"
            className="btn-outline h-8 px-2.5 text-xs bg-white dark:bg-slate-900"
            onClick={onQuickFilterPending}
          >
            Tampilkan yang Menunggu
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <FilterBar
        title="Filter Surat Pernyataan"
        from={filter.from}
        to={filter.to}
        presets={STANDARD_DATE_PRESETS}
        isPresetActive={isPresetActive}
        onSelectPreset={onSelectPreset}
        activeCount={activeExtraFilterCount}
        activeChips={[
          ...(isAdmin && filter.outlet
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
          ...(filter.category
            ? [
                {
                  key: "category",
                  label: "Kategori",
                  value:
                    categories.find((c) => c.id === filter.category)?.name ??
                    "Terpilih",
                  onRemove: () => onApplyPatch({ category: "" }),
                },
              ]
            : []),
          ...(filter.status
            ? [
                {
                  key: "status",
                  label: "Status",
                  value:
                    filter.status === "pending_spv"
                      ? "Menunggu SPV"
                      : filter.status === "approved"
                        ? "Disetujui SPV"
                        : "Ditolak SPV",
                  onRemove: () => onApplyPatch({ status: "" }),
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
          label: "Pencarian cepat (langsung berlaku)",
          children: (
            <div className="relative w-full sm:w-80">
              <label className="sr-only" htmlFor={`${baseId}-search`}>
                Cari surat pernyataan
              </label>
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: "var(--muted)" }}
              />
              <input
                id={`${baseId}-search`}
                type="search"
                className="input pl-9 h-9 text-base sm:text-sm"
                placeholder="Cari no. surat, kasir, produk..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          ),
        }}
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <DateRangePicker
            from={draftFilter.from}
            to={draftFilter.to}
            onFromChange={(val) => onDraftChange("from", val)}
            onToChange={(val) => onDraftChange("to", val)}
          />
          {isAdmin && (
            <div>
              <label className="label" htmlFor={`${baseId}-outlet`}>
                Outlet
              </label>
              <select
                id={`${baseId}-outlet`}
                className="input"
                value={draftFilter.outlet}
                onChange={(e) => onDraftChange("outlet", e.target.value)}
              >
                <option value="">Semua outlet</option>
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="label" htmlFor={`${baseId}-category`}>
              Kategori
            </label>
            <select
              id={`${baseId}-category`}
              className="input"
              value={draftFilter.category}
              onChange={(e) => onDraftChange("category", e.target.value)}
            >
              <option value="">Semua kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor={`${baseId}-status`}>
              Status
            </label>
            <select
              id={`${baseId}-status`}
              className="input"
              value={draftFilter.status}
              onChange={(e) => onDraftChange("status", e.target.value)}
            >
              <option value="">Semua status</option>
              <option value="pending_spv">Menunggu SPV</option>
              <option value="approved">Disetujui SPV</option>
              <option value="rejected">Ditolak SPV</option>
            </select>
          </div>
        </div>
      </FilterBar>

      {loadError && (
        <ErrorState
          title="Daftar surat pernyataan gagal dimuat"
          message={loadError}
          onRetry={onReload}
          retryText="Muat ulang"
        />
      )}

      {!loadError && (
        <div className="card p-3 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold">Daftar Berita Acara</h2>
            <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
              {filteredStatements.length} surat ditemukan
            </span>
          </div>

          {filteredStatements.length === 0 ? (
            <EmptyState
              embedded
              title="Belum ada surat pernyataan produk"
              description="Buat surat baru dengan tanda tangan digital kasir atau ubah rentang filter."
              action={
                <button
                  type="button"
                  className="btn-primary"
                  onClick={onGoToInput}
                >
                  <Plus size={15} />
                  Buat Surat Baru
                </button>
              }
            />
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="space-y-2.5 sm:hidden">
                {filteredStatements.map((s) => {
                  const meta = statusMeta(s.status);
                  const items = s.product_statement_items ?? [];
                  const totalQty = calculateItemsTotalQty(items);
                  const photoCount = s.product_statement_photos?.length ?? 0;
                  return (
                    <div
                      key={s.id}
                      className="rounded-xl bg-slate-50/90 p-3 space-y-2 dark:bg-slate-800/45"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-semibold">
                            {s.statement_number}
                          </div>
                          <div className="text-xs" style={{ color: "var(--muted)" }}>
                            {formatLongDateID(s.statement_date)} ·{" "}
                            {s.outlets?.name ?? "-"}
                          </div>
                        </div>
                        <span
                          className={cn(
                            "inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                            meta.className,
                          )}
                        >
                          {meta.shortLabel}
                        </span>
                      </div>

                      <div className="space-y-1 text-xs">
                        <div>
                          <strong>{s.cashier_name}</strong>{" "}
                          <span style={{ color: "var(--muted)" }}>
                            ({s.division})
                          </span>
                        </div>
                        {s.product_statement_categories && (
                          <div>
                            <span
                              className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium"
                              style={{ borderColor: "var(--border)" }}
                            >
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{
                                  backgroundColor:
                                    s.product_statement_categories.color,
                                }}
                              />
                              {s.product_statement_categories.name}
                            </span>
                          </div>
                        )}
                        <div className="font-medium">
                          {items.length > 0
                            ? items
                                .map((it) =>
                                  formatStatementProductLine(
                                    it.product_name,
                                    it.qty,
                                  ),
                                )
                                .join(", ")
                            : "-"}{" "}
                          <span style={{ color: "var(--muted)" }}>
                            (Total {totalQty})
                          </span>
                        </div>
                        <p
                          className="line-clamp-2"
                          style={{ color: "var(--muted)" }}
                        >
                          {s.description}
                        </p>
                      </div>

                      <div
                        className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <div className="text-[11px] flex flex-wrap items-center gap-2" style={{ color: "var(--muted)" }}>
                          {photoCount > 0 ? (
                            <span className="inline-flex items-center gap-1">
                              <Camera size={12} /> {photoCount} foto
                            </span>
                          ) : (
                            "Tanpa foto"
                          )}
                          {s.google_review_url &&
                            isAllowedGoogleReviewUrl(s.google_review_url) && (
                              <a
                                href={s.google_review_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
                              >
                                <ExternalLink size={11} aria-hidden />
                                Google Review
                              </a>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            className="btn-primary h-8 px-2.5 text-xs"
                            onClick={() => setDetailStatement(s)}
                          >
                            <Eye size={13} />
                            {isAdmin && s.status === "pending_spv"
                              ? "Periksa"
                              : "Detail"}
                          </button>
                          <Link
                            href={`/statements/${s.id}/print`}
                            prefetch={false}
                            className="btn-outline h-8 px-2.5 text-xs"
                            aria-label={`Cetak ${s.statement_number}`}
                          >
                            <Printer size={13} />
                          </Link>
                          {canMutate(s) && (
                            <button
                              type="button"
                              className="btn-outline h-8 px-2.5 text-xs"
                              aria-label={`Edit ${s.statement_number}`}
                              onClick={() => setEditingStatement(s)}
                            >
                              <Pencil size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-auto sm:block">
                <table className="table min-w-[920px]">
                  <thead>
                    <tr>
                      <th>No. Surat &amp; Tanggal</th>
                      <th>Kasir / Outlet</th>
                      <th>Kategori</th>
                      <th>Produk</th>
                      <th>Status</th>
                      <th className="text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStatements.map((s) => {
                      const meta = statusMeta(s.status);
                      const items = s.product_statement_items ?? [];
                      const totalQty = calculateItemsTotalQty(items);
                      const photoCount = s.product_statement_photos?.length ?? 0;
                      return (
                        <tr key={s.id}>
                          <td>
                            <div className="font-mono text-xs font-semibold">
                              {s.statement_number}
                            </div>
                            <div
                              className="text-xs"
                              style={{ color: "var(--muted)" }}
                            >
                              {formatLongDateID(s.statement_date)}
                            </div>
                          </td>
                          <td>
                            <div className="font-semibold">{s.cashier_name}</div>
                            <div
                              className="text-xs"
                              style={{ color: "var(--muted)" }}
                            >
                              {s.division} · {s.outlets?.name ?? "-"}
                            </div>
                          </td>
                          <td>
                            {s.product_statement_categories ? (
                              <span
                                className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap"
                                style={{ borderColor: "var(--border)" }}
                              >
                                <span
                                  className="h-2 w-2 rounded-full shrink-0"
                                  style={{
                                    backgroundColor:
                                      s.product_statement_categories.color,
                                  }}
                                />
                                {s.product_statement_categories.name}
                              </span>
                            ) : (
                              <span
                                className="text-xs"
                                style={{ color: "var(--muted)" }}
                              >
                                -
                              </span>
                            )}
                          </td>
                          <td className="max-w-[260px]">
                            <div className="text-xs font-medium line-clamp-2">
                              {items.length > 0
                                ? items
                                    .map((it) =>
                                      formatStatementProductLine(
                                        it.product_name,
                                        it.qty,
                                      ),
                                    )
                                    .join(", ")
                                : "-"}
                            </div>
                            <div
                              className="text-[11px] flex flex-wrap items-center gap-2 mt-0.5"
                              style={{ color: "var(--muted)" }}
                            >
                              <span>Total {totalQty} pcs</span>
                              {photoCount > 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <Camera size={11} /> {photoCount} foto
                                </span>
                              )}
                              {s.google_review_url &&
                                isAllowedGoogleReviewUrl(s.google_review_url) && (
                                  <a
                                    href={s.google_review_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
                                  >
                                    <ExternalLink size={11} aria-hidden />
                                    Google Review
                                  </a>
                                )}
                            </div>
                          </td>
                          <td>
                            <span
                              className={cn(
                                "inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
                                meta.className,
                              )}
                            >
                              {meta.label}
                            </span>
                          </td>
                          <td className="text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                className={cn(
                                  "h-8 px-2.5 text-xs",
                                  isAdmin && s.status === "pending_spv"
                                    ? "btn-primary"
                                    : "btn-outline",
                                )}
                                onClick={() => setDetailStatement(s)}
                              >
                                <Eye size={13} />
                                {isAdmin && s.status === "pending_spv"
                                  ? "Approval"
                                  : "Detail"}
                              </button>
                              <Link
                                href={`/statements/${s.id}/print`}
                                prefetch={false}
                                className="btn-outline h-8 px-2.5 text-xs"
                                title="Cetak / PDF"
                                aria-label={`Cetak ${s.statement_number}`}
                              >
                                <Printer size={13} />
                              </Link>
                              {canMutate(s) && (
                                <>
                                  <button
                                    type="button"
                                    className="btn-outline h-8 px-2.5 text-xs"
                                    title="Edit"
                                    aria-label={`Edit ${s.statement_number}`}
                                    onClick={() => setEditingStatement(s)}
                                  >
                                    <Pencil size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-outline h-8 px-2.5 text-xs text-red-600 dark:text-red-400"
                                    title="Hapus"
                                    aria-label={`Hapus ${s.statement_number}`}
                                    onClick={() => setDeletingStatement(s)}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Modal Detail & Approval */}
      {detailStatement && (
        <StatementDetailModal
          statement={detailStatement}
          isAdmin={isAdmin}
          userFullName={userFullName}
          spvProfile={spvProfile}
          onClose={() => setDetailStatement(null)}
          onEdit={() => {
            const target = detailStatement;
            setDetailStatement(null);
            setEditingStatement(target);
          }}
          onDelete={() => setDeletingStatement(detailStatement)}
          onPreviewPhoto={setPreviewPhoto}
          onDeletePhoto={setDeletingPhoto}
          onReload={onReload}
        />
      )}

      {/* Modal Edit */}
      {editingStatement && (
        <StatementEditModal
          statement={editingStatement}
          isAdmin={isAdmin}
          outlets={outlets}
          categories={categories}
          products={products}
          cashierSuggestions={cashierSuggestions}
          onClose={() => setEditingStatement(null)}
          onDeletePhoto={setDeletingPhoto}
          onReload={onReload}
        />
      )}

      {/* Lightbox Foto */}
      {previewPhoto && (
        <Modal
          open
          title={previewPhoto.caption || previewPhoto.file_name}
          size="xl"
          onClose={() => setPreviewPhoto(null)}
        >
          <div className="space-y-3">
            <img
              src={statementEvidenceUrl(previewPhoto.id)}
              alt={previewPhoto.caption || previewPhoto.file_name}
              className="mx-auto max-h-[70vh] w-auto rounded-lg object-contain bg-slate-100 dark:bg-slate-900"
            />
            <div className="flex items-center justify-between text-xs" style={{ color: "var(--muted)" }}>
              <span>
                {previewPhoto.file_name} · {formatFileSize(previewPhoto.file_size)}
              </span>
              <a
                href={statementEvidenceUrl(previewPhoto.id)}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-red-700 hover:underline dark:text-red-400"
              >
                Buka ukuran penuh
              </a>
            </div>
          </div>
        </Modal>
      )}

      {/* Confirm Delete Statement */}
      <ConfirmDialog
        open={Boolean(deletingStatement)}
        title="Hapus Surat Pernyataan?"
        message={`Surat "${deletingStatement?.statement_number ?? ""}" beserta seluruh item produk dan foto buktinya akan dihapus permanen.`}
        confirmText="Hapus Permanen"
        danger
        busy={actionPending}
        onClose={() => setDeletingStatement(null)}
        onConfirm={handleConfirmDeleteStatement}
      />

      {/* Confirm Delete Photo */}
      <ConfirmDialog
        open={Boolean(deletingPhoto)}
        title="Hapus Foto Bukti?"
        message={`Foto "${deletingPhoto?.file_name ?? ""}" akan dihapus dari surat ini.`}
        confirmText="Hapus Foto"
        danger
        busy={actionPending}
        onClose={() => setDeletingPhoto(null)}
        onConfirm={handleConfirmDeletePhoto}
      />
    </div>
  );
}

function StatementDetailModal({
  statement,
  isAdmin,
  userFullName,
  spvProfile,
  onClose,
  onEdit,
  onDelete,
  onPreviewPhoto,
  onDeletePhoto,
  onReload,
}: {
  statement: ProductStatement;
  isAdmin: boolean;
  userFullName: string;
  spvProfile: SpvSignatureProfile | null;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onPreviewPhoto: (photo: StatementPhoto) => void;
  onDeletePhoto: (photo: StatementPhoto) => void;
  onReload: () => void;
}) {
  const baseId = useId();
  const [pending, startTransition] = useTransition();

  const [spvName, setSpvName] = useState(spvProfile?.signer_name ?? userFullName);
  const [mode, setMode] = useState<"approve" | "reject">("approve");
  const [useSavedSig, setUseSavedSig] = useState(Boolean(spvProfile));
  const [freshSig, setFreshSig] = useState<string | null>(null);
  const [saveAsDefault, setSaveAsDefault] = useState(!spvProfile);
  const [spvNotes, setSpvNotes] = useState("");
  const [stockDisposalEnabled, setStockDisposalEnabled] = useState(true);
  const [disposalPreview, setDisposalPreview] =
    useState<StatementDisposalPreview | null>(null);
  const [disposalLoading, setDisposalLoading] = useState(false);

  const meta = statusMeta(statement.status);
  const items = statement.product_statement_items ?? [];
  const photos = statement.product_statement_photos ?? [];
  const totalQty = calculateItemsTotalQty(items);
  const totalHpp = isAdmin ? calculateItemsTotalHpp(items) : 0;
  const canEdit = isAdmin || statement.status === "pending_spv";
  const {
    signatures,
    loading: sigLoading,
    error: sigError,
    retry: retrySignatures,
  } = useStatementSignatures(statement);

  useEffect(() => {
    if (!isAdmin || statement.status !== "pending_spv") return;
    let cancelled = false;
    const t = window.setTimeout(() => {
      void (async () => {
        setDisposalLoading(true);
        const preview = await previewStatementStockDisposalAction(statement.id);
        if (cancelled) return;
        setDisposalPreview(preview);
        setDisposalLoading(false);
      })();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [isAdmin, statement.id, statement.status]);

  function handleApprove() {
    if (!useSavedSig && !freshSig) {
      toast("Goreskan tanda tangan SPV terlebih dahulu", "error");
      return;
    }
    startTransition(async () => {
      const res = await approveProductStatement(statement.id, {
        spv_name: spvName,
        use_saved_signature: useSavedSig,
        signature_data: useSavedSig ? null : freshSig,
        save_as_default: !useSavedSig && saveAsDefault,
        spv_notes: spvNotes,
        stock_disposal_mode: stockDisposalEnabled ? "available" : "skip",
      });
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      if ("stockDisposalError" in res && res.stockDisposalError) {
        toast(
          `Surat disetujui, namun potong stok gagal: ${res.stockDisposalError}`,
          "info",
        );
      } else {
        const dispStatus = (
          "stockDisposal" in res
            ? (res.stockDisposal as { status?: string } | null)
            : null
        )?.status;
        if (dispStatus === "deducted") {
          toast("Surat disetujui & stok disposal otomatis dipotong.", "success");
        } else if (dispStatus === "partial") {
          toast(
            "Surat disetujui & sisa stok tersedia dipotong sebagian.",
            "info",
          );
        } else {
          toast("Surat pernyataan disetujui & ditandatangani SPV", "success");
        }
      }
      setSpvNotes("");
      onReload();
    });
  }

  function handleReject() {
    if (spvNotes.trim().length < 3) {
      toast("Isi alasan penolakan minimal 3 karakter", "error");
      return;
    }
    startTransition(async () => {
      const res = await rejectProductStatement(statement.id, {
        spv_name: spvName,
        spv_notes: spvNotes,
      });
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Surat pernyataan ditolak", "success");
      setSpvNotes("");
      onReload();
    });
  }

  function handleReopen() {
    startTransition(async () => {
      const res = await reopenProductStatement(statement.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Status dikembalikan ke Menunggu SPV", "success");
      onReload();
    });
  }

  return (
    <Modal
      open
      title={`Berita Acara ${statement.statement_number}`}
      size="xl"
      onClose={() => {
        if (!pending) onClose();
      }}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={cn(
              "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold",
              meta.className,
            )}
          >
            {meta.label}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href={`/statements/${statement.id}/print`}
              prefetch={false}
              className="btn-primary h-8 px-3 text-xs"
            >
              <Printer size={14} />
              Cetak / Simpan PDF
            </Link>
            {canEdit && (
              <>
                <button
                  type="button"
                  className="btn-outline h-8 px-2.5 text-xs"
                  disabled={pending}
                  onClick={onEdit}
                >
                  <Pencil size={13} />
                  Edit
                </button>
                <button
                  type="button"
                  className="btn-outline h-8 px-2.5 text-xs text-red-600 dark:text-red-400"
                  disabled={pending}
                  onClick={onDelete}
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Ringkasan Surat */}
        <div className="grid grid-cols-1 gap-2 rounded-xl bg-slate-50/90 p-3 text-sm sm:grid-cols-2 dark:bg-slate-800/45">
          <div>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Tanggal
            </span>
            <div className="font-semibold">
              {formatLongDateID(statement.statement_date)}
            </div>
          </div>
          <div>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Outlet
            </span>
            <div className="font-semibold">{statement.outlets?.name ?? "-"}</div>
          </div>
          <div>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Nama Kasir
            </span>
            <div className="font-semibold">{statement.cashier_name}</div>
          </div>
          <div>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Divisi
            </span>
            <div className="font-semibold">{statement.division}</div>
          </div>
          <div className="sm:col-span-2">
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Kategori
            </span>
            <div className="font-medium mt-0.5">
              {statement.product_statement_categories ? (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      backgroundColor:
                        statement.product_statement_categories.color,
                    }}
                  />
                  {statement.product_statement_categories.name}
                </span>
              ) : (
                "-"
              )}
            </div>
          </div>
        </div>

        {/* Produk */}
        <div className="space-y-1.5">
          <div className="text-xs font-semibold uppercase" style={{ color: "var(--muted)" }}>
            Produk ({totalQty} pcs)
          </div>
          <div className="rounded-xl bg-slate-50/90 overflow-hidden dark:bg-slate-800/45">
            <table className="table">
              <thead>
                <tr>
                  <th>Nama Produk</th>
                  <th className="text-right">Qty</th>
                  {isAdmin && <th className="text-right">Estimasi HPP</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id}>
                    <td className="font-medium">{it.product_name}</td>
                    <td className="text-right tabular-nums">{it.qty}</td>
                    {isAdmin && (
                      <td className="text-right tabular-nums text-xs">
                        {formatIDR(Number(it.total_hpp ?? 0))}
                      </td>
                    )}
                  </tr>
                ))}
                {isAdmin && totalHpp > 0 && (
                  <tr className="font-bold">
                    <td>Total Estimasi HPP</td>
                    <td className="text-right tabular-nums">{totalQty}</td>
                    <td className="text-right tabular-nums">
                      {formatIDR(totalHpp)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Keterangan */}
        <div className="space-y-1">
          <div className="text-xs font-semibold uppercase" style={{ color: "var(--muted)" }}>
            Keterangan
          </div>
          <div className="rounded-xl bg-slate-50/90 p-3 text-sm whitespace-pre-wrap dark:bg-slate-800/45">
            {statement.description}
          </div>
        </div>

        {/* Link & Snapshot Google Review */}
        {statement.google_review_url && (
          <GoogleReviewCard
            url={statement.google_review_url}
            snapshot={statement.google_review_snapshot}
          />
        )}

        {/* Foto Bukti */}
        {photos.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs font-semibold uppercase" style={{ color: "var(--muted)" }}>
              Lampiran Foto Bukti ({photos.length})
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  className="rounded-xl bg-slate-50/90 overflow-hidden dark:bg-slate-800/45"
                >
                  <button
                    type="button"
                    className="block w-full h-28 bg-slate-100 dark:bg-slate-900 overflow-hidden"
                    onClick={() => onPreviewPhoto(photo)}
                    aria-label={`Perbesar foto ${photo.caption || photo.file_name}`}
                  >
                    <img
                      src={statementEvidenceUrl(photo.id)}
                      alt={photo.caption || photo.file_name}
                      className="h-full w-full object-cover hover:scale-105 transition"
                    />
                  </button>
                  <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-[11px]">
                    <span className="truncate" style={{ color: "var(--muted)" }}>
                      {photo.caption || photo.file_name}
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        className="text-red-600 hover:underline shrink-0 dark:text-red-400"
                        onClick={() => onDeletePhoto(photo)}
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tanda Tangan */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-slate-50/90 p-3 text-center space-y-1 dark:bg-slate-800/45">
            <div className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
              Yang Mengajukan (Kasir)
            </div>
            <div className="mx-auto flex h-24 items-center justify-center rounded-xl bg-white p-1 border border-slate-200">
              {sigLoading ? (
                <div className="flex items-center gap-1.5 text-xs text-slate-600">
                  <Loader2 size={14} className="animate-spin" />
                  <span>Memuat tanda tangan...</span>
                </div>
              ) : sigError ? (
                <div className="flex flex-col items-center gap-1 px-2 text-xs text-red-700">
                  <span>Gagal memuat tanda tangan</span>
                  <button
                    type="button"
                    className="underline font-medium hover:text-red-800"
                    onClick={retrySignatures}
                  >
                    Muat ulang
                  </button>
                </div>
              ) : signatures?.cashier_signature_data ? (
                <img
                  src={signatures.cashier_signature_data}
                  alt={`Tanda tangan ${statement.cashier_name}`}
                  className="max-h-20 w-auto object-contain"
                />
              ) : (
                <span className="text-xs text-slate-600">
                  Tanda tangan tidak tersedia
                </span>
              )}
            </div>
            <div className="text-sm font-semibold">
              ( {statement.cashier_name} )
            </div>
            <div className="text-[11px]" style={{ color: "var(--muted)" }}>
              Ditandatangani {isoToWIBDisplay(statement.cashier_signed_at)} WIB
            </div>
          </div>

          <div className="rounded-xl bg-slate-50/90 p-3 text-center space-y-1 dark:bg-slate-800/45">
            <div className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
              Mengetahui (Supervisor / SPV)
            </div>
            {statement.status === "approved" ? (
              <>
                <div className="mx-auto flex h-24 items-center justify-center rounded-xl bg-white p-1 border border-slate-200">
                  {sigLoading ? (
                    <div className="flex items-center gap-1.5 text-xs text-slate-600">
                      <Loader2 size={14} className="animate-spin" />
                      <span>Memuat tanda tangan...</span>
                    </div>
                  ) : sigError ? (
                    <div className="flex flex-col items-center gap-1 px-2 text-xs text-red-700">
                      <span>Gagal memuat tanda tangan</span>
                      <button
                        type="button"
                        className="underline font-medium hover:text-red-800"
                        onClick={retrySignatures}
                      >
                        Muat ulang
                      </button>
                    </div>
                  ) : signatures?.spv_signature_data ? (
                    <img
                      src={signatures.spv_signature_data}
                      alt={`Tanda tangan ${statement.spv_name ?? "SPV"}`}
                      className="max-h-20 w-auto object-contain"
                    />
                  ) : (
                    <span className="text-xs text-slate-600">
                      Tanda tangan tidak tersedia
                    </span>
                  )}
                </div>
                <div className="text-sm font-semibold">
                  ( {statement.spv_name} )
                </div>
                {statement.spv_signed_at && (
                  <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                    Disetujui {isoToWIBDisplay(statement.spv_signed_at)} WIB
                  </div>
                )}
              </>
            ) : statement.status === "rejected" ? (
              <div className="flex h-28 flex-col items-center justify-center rounded-xl bg-red-50/75 p-2 text-xs text-red-700 dark:bg-red-950/35 dark:text-red-300">
                <XCircle size={22} className="mb-1" />
                <strong>Ditolak oleh {statement.spv_name ?? "SPV"}</strong>
                {statement.spv_notes && (
                  <p className="mt-1 line-clamp-3">{statement.spv_notes}</p>
                )}
              </div>
            ) : (
              <div
                className="flex h-28 items-center justify-center rounded-xl border border-dashed text-xs"
                style={{
                  borderColor: "var(--border)",
                  color: "var(--muted)",
                }}
              >
                Belum ditandatangani SPV (kosong saat dicetak)
              </div>
            )}
            {statement.status === "approved" && statement.spv_notes && (
              <div
                className="text-xs pt-1 text-left"
                style={{ color: "var(--muted)" }}
              >
                Catatan SPV: {statement.spv_notes}
              </div>
            )}
            {statement.status === "approved" &&
              statement.stock_disposal_status &&
              statement.stock_disposal_status !== "none" && (
                <div className="pt-1 flex justify-center">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 text-[11px] font-semibold",
                      statement.stock_disposal_status === "deducted"
                        ? "text-emerald-700 dark:text-emerald-300"
                        : statement.stock_disposal_status === "partial"
                          ? "text-amber-700 dark:text-amber-300"
                          : "text-slate-600 dark:text-slate-300",
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        statement.stock_disposal_status === "deducted"
                          ? "bg-emerald-500"
                          : statement.stock_disposal_status === "partial"
                            ? "bg-amber-500"
                            : "bg-slate-400 dark:bg-slate-500",
                      )}
                      aria-hidden="true"
                    />
                    {statement.stock_disposal_status === "deducted"
                      ? "Stok disposal terpotong"
                      : statement.stock_disposal_status === "partial"
                        ? "Stok terpotong sebagian"
                        : "Disetujui tanpa potong stok"}
                  </span>
                </div>
              )}
          </div>
        </div>

        {/* Panel Approval Admin */}
        {isAdmin && statement.status === "pending_spv" && (
          <div className="rounded-xl bg-slate-50/90 p-3.5 space-y-3 dark:bg-slate-800/45">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold">Keputusan Supervisor (SPV)</div>
              <div
                className="inline-flex rounded-xl border p-0.5 text-xs"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "var(--card)",
                }}
              >
                <button
                  type="button"
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition",
                    mode === "approve"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-700 dark:text-slate-300",
                  )}
                  onClick={() => setMode("approve")}
                >
                  <CheckCircle2 size={13} />
                  Setujui &amp; TTD
                </button>
                <button
                  type="button"
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition",
                    mode === "reject"
                      ? "bg-red-600 text-white"
                      : "text-slate-700 dark:text-slate-300",
                  )}
                  onClick={() => setMode("reject")}
                >
                  <XCircle size={13} />
                  Tolak
                </button>
              </div>
            </div>

            <div>
              <label className="label" htmlFor={`${baseId}-spv-name`}>
                Nama Supervisor (SPV)
              </label>
              <input
                id={`${baseId}-spv-name`}
                type="text"
                className="input mt-1"
                maxLength={100}
                value={spvName}
                onChange={(e) => setSpvName(e.target.value)}
                required
              />
            </div>

            {mode === "approve" ? (
              <>
                {spvProfile && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={cn(
                        "btn-outline h-8 px-2.5 text-xs",
                        useSavedSig &&
                          "border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200",
                      )}
                      onClick={() => setUseSavedSig(true)}
                    >
                      Pakai TTD Tersimpan
                    </button>
                    <button
                      type="button"
                      className={cn(
                        "btn-outline h-8 px-2.5 text-xs",
                        !useSavedSig &&
                          "border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200",
                      )}
                      onClick={() => setUseSavedSig(false)}
                    >
                      Tanda Tangan Baru
                    </button>
                  </div>
                )}

                {useSavedSig && spvProfile ? (
                  <div className="rounded-xl border border-slate-300 bg-white p-3 text-center">
                    <img
                      src={spvProfile.signature_data}
                      alt={`TTD tersimpan ${spvProfile.signer_name}`}
                      className="mx-auto max-h-24 w-auto object-contain"
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <SignaturePad
                      id={`${baseId}-spv-fresh-sig`}
                      label="Goresan Tanda Tangan SPV"
                      required
                      heightClassName="h-36"
                      onChange={setFreshSig}
                    />
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveAsDefault}
                        onChange={(e) => setSaveAsDefault(e.target.checked)}
                        className="h-4 w-4 rounded-lg"
                      />
                      <span>
                        Simpan tanda tangan ini sebagai TTD default SPV saya
                      </span>
                    </label>
                  </div>
                )}

                <div className="rounded-xl bg-white/80 p-3 space-y-2 text-xs dark:bg-slate-900/50">
                  <label
                    htmlFor={`${baseId}-stock-disposal`}
                    className="flex cursor-pointer items-start gap-2"
                  >
                    <input
                      id={`${baseId}-stock-disposal`}
                      type="checkbox"
                      checked={stockDisposalEnabled}
                      onChange={(e) => setStockDisposalEnabled(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-emerald-600"
                    />
                    <span>
                      <strong className="text-[color:var(--fg)]">
                        Potong stok otomatis saat disetujui
                      </strong>
                      {disposalPreview && (
                        <span
                          className="block mt-0.5"
                          style={{ color: "var(--muted)" }}
                        >
                          Jenis disposal:{" "}
                          {DISPOSAL_MOVEMENT_LABELS[disposalPreview.movementType]}
                        </span>
                      )}
                    </span>
                  </label>

                  {disposalLoading ? (
                    <div
                      className="flex items-center gap-1.5"
                      style={{ color: "var(--muted)" }}
                    >
                      <Loader2 size={13} className="animate-spin" />
                      Memeriksa stok sistem outlet...
                    </div>
                  ) : disposalPreview?.error ? (
                    <p className="text-red-600 dark:text-red-400">
                      Preview stok gagal: {disposalPreview.error}
                    </p>
                  ) : disposalPreview && disposalPreview.items.length > 0 ? (
                    <div className="space-y-1.5">
                      <ul className="space-y-1 tabular-nums">
                        {disposalPreview.items.map((it) => (
                          <li
                            key={it.productId}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="truncate font-medium">
                              {it.sku} — {it.productName}
                            </span>
                            <span
                              className={cn(
                                "shrink-0 font-semibold",
                                it.shortage > 0
                                  ? "text-amber-700 dark:text-amber-300"
                                  : "text-emerald-700 dark:text-emerald-300",
                              )}
                            >
                              {it.needed} {it.unit} (stok {it.available})
                            </span>
                          </li>
                        ))}
                      </ul>
                      {disposalPreview.hasShortage && stockDisposalEnabled && (
                        <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                          Stok sistem kurang untuk sebagian item. Jika tetap
                          dicentang, sistem hanya memotong sisa stok yang
                          tersedia (hingga 0). Lepas centang untuk menyetujui
                          tanpa memotong stok.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p style={{ color: "var(--muted)" }}>
                      Tidak ada item pada surat ini yang terhubung ke SKU stok
                      aktif.
                    </p>
                  )}
                </div>

                <div>
                  <label className="label" htmlFor={`${baseId}-spv-notes`}>
                    Catatan SPV (opsional)
                  </label>
                  <textarea
                    id={`${baseId}-spv-notes`}
                    className="input mt-1 min-h-[68px]"
                    maxLength={500}
                    value={spvNotes}
                    onChange={(e) => setSpvNotes(e.target.value)}
                    placeholder="Misal: Sudah diverifikasi stok outlet."
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    className="btn-primary bg-emerald-600 hover:bg-emerald-700"
                    disabled={pending || !spvName.trim()}
                    onClick={handleApprove}
                  >
                    {pending ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        Memproses...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={15} />
                        Setujui &amp; Tandatangani
                      </>
                    )}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="label" htmlFor={`${baseId}-reject-notes`}>
                    Alasan Penolakan
                  </label>
                  <textarea
                    id={`${baseId}-reject-notes`}
                    className="input mt-1 min-h-[80px]"
                    maxLength={500}
                    required
                    value={spvNotes}
                    onChange={(e) => setSpvNotes(e.target.value)}
                    placeholder="Jelaskan mengapa surat pernyataan ditolak / perlu revisi"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    className="btn-danger"
                    disabled={pending || spvNotes.trim().length < 3}
                    onClick={handleReject}
                  >
                    {pending ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        Memproses...
                      </>
                    ) : (
                      <>
                        <XCircle size={15} />
                        Tolak Surat
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {isAdmin && statement.status !== "pending_spv" && (
          <div className="flex justify-end">
            <button
              type="button"
              className="btn-outline h-9 text-xs"
              disabled={pending}
              onClick={handleReopen}
            >
              <RotateCcw size={14} />
              Kembalikan ke Menunggu SPV
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function StatementEditModal({
  statement,
  isAdmin,
  outlets,
  categories,
  products,
  cashierSuggestions,
  onClose,
  onDeletePhoto,
  onReload,
}: {
  statement: ProductStatement;
  isAdmin: boolean;
  outlets: StatementOutletOption[];
  categories: StatementCategory[];
  products: StatementProductOption[];
  cashierSuggestions: StatementCashierSuggestion[];
  onClose: () => void;
  onDeletePhoto: (photo: StatementPhoto) => void;
  onReload: () => void;
}) {
  const baseId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [compressing, setCompressing] = useState(false);

  const [outletId, setOutletId] = useState(statement.outlet_id);
  const [statementDate, setStatementDate] = useState(statement.statement_date);
  const [cashierId, setCashierId] = useState<string | null>(
    () =>
      statement.cashier_id ??
      resolveMatchedCashierId(
        statement.cashier_name,
        statement.outlet_id,
        cashierSuggestions,
      ),
  );
  const [cashierName, setCashierName] = useState(statement.cashier_name);
  const [division, setDivision] = useState(statement.division);
  const [categoryId, setCategoryId] = useState(statement.category_id ?? "");
  const [description, setDescription] = useState(statement.description);
  const [googleReviewUrl, setGoogleReviewUrl] = useState(
    statement.google_review_url ?? "",
  );
  const [googleReviewSnapshot, setGoogleReviewSnapshot] =
    useState<GoogleReviewSnapshot | null>(
      statement.google_review_snapshot ?? null,
    );
  const [googleReviewDuplicate, setGoogleReviewDuplicate] =
    useState<GoogleReviewDuplicate | null>(null);
  const [items, setItems] = useState<EditItem[]>(() =>
    (statement.product_statement_items ?? []).length > 0
      ? (statement.product_statement_items ?? []).map((it) => ({
          key: `edit-${it.id}`,
          mode: it.product_variant_id ? "master" : "manual",
          product_variant_id: it.product_variant_id ?? "",
          product_name: it.product_name,
          qty: it.qty,
        }))
      : [
          {
            key: `edit-${crypto.randomUUID()}`,
            mode: products.length > 0 ? "master" : "manual",
            product_variant_id: "",
            product_name: "",
            qty: 1,
          },
        ],
  );
  const [newCashierSig, setNewCashierSig] = useState<string | null>(null);
  const [newPhotos, setNewPhotos] = useState<NewPhoto[]>([]);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const initialItemsSignature = useMemo(
    () =>
      JSON.stringify(
        (statement.product_statement_items ?? []).length > 0
          ? (statement.product_statement_items ?? []).map((it) => ({
              mode: it.product_variant_id ? "master" : "manual",
              product_variant_id: it.product_variant_id ?? "",
              product_name: it.product_name,
              qty: it.qty,
            }))
          : [
              {
                mode: products.length > 0 ? "master" : "manual",
                product_variant_id: "",
                product_name: "",
                qty: 1,
              },
            ],
      ),
    [statement.product_statement_items, products.length],
  );
  const currentItemsSignature = useMemo(
    () =>
      JSON.stringify(
        items.map((it) => ({
          mode: it.mode,
          product_variant_id: it.product_variant_id,
          product_name: it.product_name,
          qty: it.qty,
        })),
      ),
    [items],
  );
  const isDirty =
    outletId !== statement.outlet_id ||
    statementDate !== statement.statement_date ||
    cashierName !== statement.cashier_name ||
    division !== statement.division ||
    categoryId !== (statement.category_id ?? "") ||
    description !== statement.description ||
    googleReviewUrl !== (statement.google_review_url ?? "") ||
    currentItemsSignature !== initialItemsSignature ||
    Boolean(newCashierSig) ||
    newPhotos.length > 0;
  function requestClose() {
    if (pending) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }
  const {
    signatures,
    loading: sigLoading,
    error: sigError,
    retry: retrySignatures,
  } = useStatementSignatures(statement);

  const existingPhotos = statement.product_statement_photos ?? [];
  const totalPhotoCount = existingPhotos.length + newPhotos.length;

  const productOptions = useMemo(
    () => products.map((p) => ({ value: p.id, label: p.name })),
    [products],
  );
  const outletSuggestions = useMemo(
    () => cashierSuggestions.filter((c) => c.outlet_id === outletId),
    [cashierSuggestions, outletId],
  );
  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === categoryId) ?? null,
    [categories, categoryId],
  );
  const showGoogleReviewSection =
    isGoogleReviewCategoryName(selectedCategory?.name) ||
    Boolean(googleReviewUrl.trim());

  useEffect(() => {
    return () => {
      for (const p of newPhotos) URL.revokeObjectURL(p.previewUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateItem(key: string, patch: Partial<EditItem>) {
    setItems((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  async function handleAddPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!selected.length) return;

    const remaining = MAX_STATEMENT_PHOTOS - totalPhotoCount;
    if (remaining <= 0) {
      toast(`Maksimal ${MAX_STATEMENT_PHOTOS} foto bukti per surat`, "error");
      return;
    }

    setCompressing(true);
    try {
      const added: NewPhoto[] = [];
      for (const rawFile of selected.slice(0, remaining)) {
        try {
          const compressed = await compressEvidenceImage(rawFile);
          added.push({
            key: `new-${crypto.randomUUID()}`,
            file: compressed,
            previewUrl: URL.createObjectURL(compressed),
            caption: "",
          });
        } catch (err: unknown) {
          toast(
            err instanceof Error ? err.message : "Gagal memproses gambar",
            "error",
          );
        }
      }
      if (added.length > 0) setNewPhotos((prev) => [...prev, ...added]);
    } finally {
      setCompressing(false);
    }
  }

  function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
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
    if (googleReviewUrl.trim() && googleReviewDuplicate) {
      toast(
        `Link Google Review sudah dipakai pada ${googleReviewDuplicate.statementNumber}`,
        "error",
      );
      return;
    }

    startTransition(async () => {
      const cleanReviewUrl = googleReviewUrl.trim();
      const res = await updateProductStatement(statement.id, {
        outlet_id: isAdmin ? outletId : undefined,
        statement_date: statementDate,
        cashier_id: cashierId,
        cashier_name: cashierName,
        division,
        category_id: categoryId || null,
        description,
        items: cleanItems,
        cashier_signature_data: newCashierSig || null,
        google_review_url: cleanReviewUrl || null,
        google_review_snapshot: cleanReviewUrl ? googleReviewSnapshot : null,
      });
      if (res?.error) {
        toast(res.error, "error");
        return;
      }

      if (newPhotos.length > 0) {
        try {
          const fd = new FormData();
          fd.set("statement_id", statement.id);
          for (const photo of newPhotos) {
            fd.append("files", photo.file);
            fd.append("captions", photo.caption.trim());
          }
          const uploadRes = await fetch("/api/product-statements/evidence", {
            method: "POST",
            body: fd,
          });
          if (!uploadRes.ok) {
            const payload = await uploadRes.json().catch(() => ({}));
            toast(
              payload?.error ?? "Data surat tersimpan, tapi foto baru gagal diunggah",
              "error",
            );
            onReload();
            onClose();
            return;
          }
        } catch {
          toast("Data surat tersimpan, tapi koneksi unggah foto gagal", "error");
          onReload();
          onClose();
          return;
        }
      }

      toast("Surat pernyataan berhasil diperbarui", "success");
      onReload();
      onClose();
    });
  }

  return (
    <>
    <Modal
      open
      title={`Edit Surat ${statement.statement_number}`}
      size="xl"
      onClose={requestClose}
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {isAdmin && (
            <div>
              <label className="label" htmlFor={`${baseId}-edit-outlet`}>
                Outlet
              </label>
              <select
                id={`${baseId}-edit-outlet`}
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
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="min-w-0">
            <label className="label" htmlFor={`${baseId}-edit-date`}>
              Tanggal Surat
            </label>
            <input
              id={`${baseId}-edit-date`}
              type="date"
              className="input mt-1"
              value={statementDate}
              onChange={(e) => setStatementDate(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="label" htmlFor={`${baseId}-edit-cashier`}>
              Nama Kasir
            </label>
            <input
              id={`${baseId}-edit-cashier`}
              type="text"
              className="input mt-1"
              maxLength={100}
              value={cashierName}
              onChange={(e) => {
                const nextName = e.target.value;
                setCashierName(nextName);
                setCashierId(
                  resolveMatchedCashierId(
                    nextName,
                    outletId,
                    cashierSuggestions,
                  ),
                );
              }}
              required
            />
            {outletSuggestions.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {outletSuggestions.map((s) => {
                  const active =
                    cashierId === s.id ||
                    normalizeNameKey(cashierName) === normalizeNameKey(s.name);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[11px] font-medium transition",
                        active
                          ? "border-red-600 bg-red-50 text-red-700 dark:border-red-500 dark:bg-red-950/40 dark:text-red-300"
                          : "hover:bg-[var(--hover)] text-[color:var(--muted)]",
                      )}
                      style={{
                        borderColor: active ? undefined : "var(--border)",
                      }}
                      onClick={() => {
                        setCashierName(s.name);
                        setCashierId(s.id);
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
            <label className="label" htmlFor={`${baseId}-edit-division`}>
              Divisi
            </label>
            <input
              id={`${baseId}-edit-division`}
              type="text"
              className="input mt-1"
              maxLength={100}
              value={division}
              onChange={(e) => setDivision(e.target.value)}
              required
            />
          </div>
          <div className={cn(isAdmin ? "sm:col-span-2" : "")}>
            <label className="label" htmlFor={`${baseId}-edit-cat`}>
              Kategori
            </label>
            <select
              id={`${baseId}-edit-cat`}
              className="input mt-1"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">-- tanpa kategori --</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {showGoogleReviewSection && (
          <GoogleReviewInputSection
            idPrefix={`${baseId}-edit`}
            url={googleReviewUrl}
            snapshot={googleReviewSnapshot}
            excludeStatementId={statement.id}
            onUrlChange={setGoogleReviewUrl}
            onSnapshotChange={setGoogleReviewSnapshot}
            onDuplicateChange={setGoogleReviewDuplicate}
          />
        )}

        {/* Item Produk */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="label">Daftar Produk</span>
            <button
              type="button"
              className="btn-outline h-8 px-2.5 text-xs"
              onClick={() =>
                setItems((prev) => [
                  ...prev,
                  {
                    key: `edit-${crypto.randomUUID()}`,
                    mode: products.length > 0 ? "master" : "manual",
                    product_variant_id: "",
                    product_name: "",
                    qty: 1,
                  },
                ])
              }
            >
              <Plus size={13} />
              Tambah
            </button>
          </div>

          {items.map((item, idx) => (
            <div
              key={item.key}
              className="rounded-xl bg-slate-50/90 p-2.5 space-y-2 dark:bg-slate-800/45"
            >
              <div className="flex items-center justify-between gap-2">
                <div
                  className="inline-flex rounded-xl border p-0.5 text-[11px]"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--card)",
                  }}
                >
                  <button
                    type="button"
                    className={cn(
                      "rounded-lg px-2 py-0.5 font-medium transition",
                      item.mode === "master"
                        ? "bg-brand text-white"
                        : "text-slate-700 dark:text-slate-300",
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
                    Master
                  </button>
                  <button
                    type="button"
                    className={cn(
                      "rounded-lg px-2 py-0.5 font-medium transition",
                      item.mode === "manual"
                        ? "bg-brand text-white"
                        : "text-slate-700 dark:text-slate-300",
                    )}
                    onClick={() =>
                      updateItem(item.key, {
                        mode: "manual",
                        product_variant_id: "",
                      })
                    }
                  >
                    Manual
                  </button>
                </div>
                {items.length > 1 && (
                  <button
                    type="button"
                    className="btn-ghost h-7 px-2 text-red-600 dark:text-red-400"
                    aria-label={`Hapus produk ${idx + 1}`}
                    onClick={() =>
                      setItems((prev) => prev.filter((r) => r.key !== item.key))
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_130px]">
                {item.mode === "master" ? (
                  <Combobox
                    id={`${baseId}-edit-prod-${item.key}`}
                    options={productOptions}
                    value={item.product_variant_id}
                    placeholder="-- pilih produk --"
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
                    id={`${baseId}-edit-prod-${item.key}`}
                    type="text"
                    className="input"
                    maxLength={150}
                    value={item.product_name}
                    onChange={(e) =>
                      updateItem(item.key, { product_name: e.target.value })
                    }
                    required
                  />
                )}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="btn-outline h-10 w-8 p-0 shrink-0"
                    onClick={() =>
                      updateItem(item.key, { qty: Math.max(1, item.qty - 1) })
                    }
                    aria-label="Kurangi qty"
                  >
                    <Minus size={13} />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    className="input text-center font-semibold px-1"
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
                    className="btn-outline h-10 w-8 p-0 shrink-0"
                    onClick={() =>
                      updateItem(item.key, { qty: Math.min(9999, item.qty + 1) })
                    }
                    aria-label="Tambah qty"
                  >
                    <Plus size={13} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div>
          <label className="label" htmlFor={`${baseId}-edit-desc`}>
            Keterangan
          </label>
          <textarea
            id={`${baseId}-edit-desc`}
            className="input mt-1 min-h-[96px]"
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
        </div>

        {/* Foto */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="label">
              Foto Bukti ({totalPhotoCount}/{MAX_STATEMENT_PHOTOS})
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={handleAddPhotos}
            />
            <button
              type="button"
              className="btn-outline h-8 px-2.5 text-xs"
              disabled={compressing || totalPhotoCount >= MAX_STATEMENT_PHOTOS}
              onClick={() => fileInputRef.current?.click()}
            >
              <Camera size={14} />
              Tambah Foto
            </button>
          </div>
          {(existingPhotos.length > 0 || newPhotos.length > 0) && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {existingPhotos.map((photo) => (
                <div
                  key={photo.id}
                  className="relative rounded-xl bg-slate-50/90 overflow-hidden dark:bg-slate-800/45"
                >
                  <img
                    src={statementEvidenceUrl(photo.id)}
                    alt={photo.caption || photo.file_name}
                    className="h-24 w-full object-cover"
                  />
                  <button
                    type="button"
                    className="absolute right-1 top-1 h-6 w-6 rounded-full bg-black/70 text-white inline-flex items-center justify-center"
                    aria-label={`Hapus foto ${photo.file_name}`}
                    onClick={() => onDeletePhoto(photo)}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
              {newPhotos.map((photo) => (
                <div
                  key={photo.key}
                  className="relative rounded-xl bg-slate-50/90 overflow-hidden dark:bg-slate-800/45"
                >
                  <img
                    src={photo.previewUrl}
                    alt="Foto baru"
                    className="h-24 w-full object-cover"
                  />
                  <button
                    type="button"
                    className="absolute right-1 top-1 h-6 w-6 rounded-full bg-black/70 text-white inline-flex items-center justify-center"
                    aria-label="Hapus foto baru"
                    onClick={() => {
                      URL.revokeObjectURL(photo.previewUrl);
                      setNewPhotos((prev) => prev.filter((p) => p.key !== photo.key));
                    }}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* TTD Kasir (biarkan preview jika tidak diubah) */}
        {sigLoading ? (
          <div className="space-y-2">
            <span className="label">
              Tanda Tangan Kasir (biarkan jika tidak berubah)
            </span>
            <div
              className="flex h-36 items-center justify-center gap-2 rounded-xl border-2 border-dashed text-xs"
              style={{ borderColor: "var(--border)", color: "var(--muted)" }}
            >
              <Loader2 size={15} className="animate-spin" />
              <span>Memuat preview tanda tangan kasir...</span>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {sigError && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                <span>
                  Preview tanda tangan sebelumnya gagal dimuat. Perubahan lain
                  tetap bisa disimpan tanpa mengubah tanda tangan.
                </span>
                <button
                  type="button"
                  className="font-semibold underline hover:opacity-80"
                  onClick={retrySignatures}
                >
                  Muat ulang
                </button>
              </div>
            )}
            <SignaturePad
              id={`${baseId}-edit-cashier-sig`}
              label="Tanda Tangan Kasir (biarkan jika tidak berubah)"
              initialPreview={
                sigError ? null : (signatures?.cashier_signature_data ?? null)
              }
              heightClassName="h-36"
              onChange={setNewCashierSig}
            />
          </div>
        )}

        <div className="flex justify-end gap-2 pt-3.5 border-t" style={{ borderColor: "var(--border)" }}>
          <button
            type="button"
            className="btn-outline"
            disabled={pending}
            onClick={requestClose}
          >
            Batal
          </button>
          <button
            type="submit"
            className="btn-primary"
            disabled={
              pending ||
              compressing ||
              Boolean(googleReviewUrl.trim() && googleReviewDuplicate)
            }
          >
            {pending ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                Menyimpan...
              </>
            ) : (
              "Simpan Perubahan"
            )}
          </button>
        </div>
      </form>
    </Modal>
    <ConfirmDialog
      open={confirmDiscard}
      title="Buang perubahan?"
      message="Perubahan pada berita acara ini belum disimpan."
      confirmText="Ya, buang"
      cancelText="Kembali edit"
      danger
      onClose={() => setConfirmDiscard(false)}
      onConfirm={() => {
        setConfirmDiscard(false);
        onClose();
      }}
    />
    </>
  );
}
