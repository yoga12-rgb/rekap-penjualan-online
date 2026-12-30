/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Landmark,
  ListChecks,
  Lock,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { toast } from "@/components/Toast";
import { BackToTop } from "@/components/ui/BackToTop";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FilterBar, type ActiveFilterChip } from "@/components/ui/FilterBar";
import { Modal } from "@/components/ui/Modal";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { daysAgoWIBKey, formatDateKeyID, todayWIBKey } from "@/lib/date";
import {
  STANDARD_DATE_PRESETS,
  getDatePresetRange,
  isDatePresetActive,
  isDateRangeInvalid,
  type StandardDatePresetKey,
} from "@/lib/filterPresets";
import {
  clearScopedFilterParams,
  copyPersistentUrlParams,
  queryString,
  setScopedFilterParams,
} from "@/lib/urlParams";
import { cn, formatIDR } from "@/lib/utils";
import {
  createBankAccount,
  deleteBankAccount,
  deleteTransferProof,
  toggleBankAccountActive,
  updateBankAccount,
  verifyTransferProof,
} from "./actions";
import {
  TRANSFER_FILE_KIND_LABELS,
  TRANSFER_SOURCE_LABELS,
  TRANSFER_STATUS_LABELS,
  buildBankRecap,
  buildDailyRecap,
  filterTransferProofs,
  getReceiptItemDiscount,
  getShippingDifference,
  getTransferMatch,
  summarizeTransferProofs,
  transferFileUrl,
  type TransferBankAccount,
  type TransferProofFile,
  type TransferProofRecord,
  type TransferStatus,
  type TransferTab,
} from "./transferData";
import { TransferFormModal } from "./TransferFormModal";

type Option = { id: string; name: string };
type TransfersFilter = {
  from: string;
  to: string;
  outlet: string;
  bank: string;
  source: "all" | "pos" | "whatsapp";
  status: "all" | TransferStatus;
  q: string;
  rangeWasReversed?: boolean;
};

function TransferStatusIndicator({ status }: { status: TransferStatus }) {
  if (status === "verified") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
        Cocok
      </span>
    );
  }
  if (status === "issue") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
        <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden />
        Bermasalah
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden />
      Menunggu Cek
    </span>
  );
}

function TransferKpiCard({
  label,
  value,
  subtext,
  active,
  valueClassName,
  onClick,
}: {
  label: string;
  value: string;
  subtext: string;
  active?: boolean;
  valueClassName?: string;
  onClick?: () => void;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick
        ? { type: "button" as const, onClick, "aria-pressed": Boolean(active) }
        : {})}
      className={cn(
        "card min-w-0 p-3 text-left sm:p-4 transition",
        onClick &&
          "hover:bg-[var(--hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
        active && "border-brand/60 dark:border-red-500/60",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className="text-xs font-semibold uppercase tracking-wide"
          style={{ color: "var(--muted)" }}
        >
          {label}
        </span>
        {active && (
          <span
            className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand dark:bg-red-400"
            aria-hidden
          />
        )}
      </div>
      <div
        className={cn(
          "mt-1 text-xl sm:text-2xl font-bold tabular-nums",
          valueClassName ?? "text-[color:var(--fg)]",
        )}
      >
        {value}
      </div>
      <div
        className="mt-0.5 text-xs tabular-nums"
        style={{ color: "var(--muted)" }}
      >
        {subtext}
      </div>
    </Tag>
  );
}

function TransferLightboxModal({
  state,
  onClose,
  onChangeIndex,
}: {
  state: { files: TransferProofFile[]; index: number; title: string } | null;
  onClose: () => void;
  onChangeIndex: (next: number) => void;
}) {
  const count = state?.files.length ?? 0;
  const idx = state?.index ?? 0;

  useEffect(() => {
    if (count <= 1) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        onChangeIndex((idx - 1 + count) % count);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onChangeIndex((idx + 1) % count);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [count, idx, onChangeIndex]);

  if (!state || state.files.length === 0) return null;
  const current = state.files[state.index] ?? state.files[0];
  const src = transferFileUrl(current.id);

  return (
    <Modal open title={state.title} size="xl" onClose={onClose}>
      <div className="space-y-3">
        <div className="relative flex min-h-[240px] items-center justify-center overflow-hidden rounded-xl bg-slate-100 p-2 dark:bg-slate-900">
          <img
            src={src}
            alt={current.file_name}
            className="max-h-[68vh] w-auto rounded-lg object-contain"
          />
          {count > 1 && (
            <>
              <button
                type="button"
                aria-label="Foto sebelumnya"
                onClick={() => onChangeIndex((idx - 1 + count) % count)}
                className="absolute left-2 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/70 text-white hover:bg-slate-950"
              >
                <ChevronLeft size={18} aria-hidden />
              </button>
              <button
                type="button"
                aria-label="Foto berikutnya"
                onClick={() => onChangeIndex((idx + 1) % count)}
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/70 text-white hover:bg-slate-950"
              >
                <ChevronRight size={18} aria-hidden />
              </button>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="tabular-nums" style={{ color: "var(--muted)" }}>
            {TRANSFER_FILE_KIND_LABELS[current.file_kind]} · {idx + 1}/{count} ·{" "}
            {current.file_name}
          </div>
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-outline h-8 px-2.5 text-xs"
          >
            <ExternalLink size={13} aria-hidden />
            Buka Penuh
          </a>
        </div>
      </div>
    </Modal>
  );
}

function VerifyIssueModal({
  target,
  busy,
  onClose,
  onSubmit,
}: {
  target: TransferProofRecord | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (note: string) => void;
}) {
  const noteId = useId();
  const [note, setNote] = useState("");

  if (!target) return null;
  return (
    <Modal open title="Tandai Bermasalah" size="md" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(note);
        }}
        className="space-y-3"
      >
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          Tuliskan alasan kenapa transfer{" "}
          <strong className="text-[color:var(--fg)] tabular-nums">
            {formatIDR(target.transfer_amount)}
          </strong>{" "}
          ditandai bermasalah agar kasir dapat menindaklanjuti.
        </p>
        <div>
          <label htmlFor={noteId} className="label mb-1 block">
            Catatan Verifikasi Admin
          </label>
          <textarea
            id={noteId}
            className="input min-h-24"
            maxLength={500}
            required
            placeholder="Contoh: Dana belum masuk mutasi BCA, atau foto terpotong."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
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
          <button type="submit" className="btn-danger" disabled={busy}>
            {busy ? "Menyimpan..." : "Tandai Bermasalah"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function BankAccountFormModal({
  open,
  editing,
  outlets,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  editing: TransferBankAccount | null;
  outlets: Option[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    label: string;
    bank_name: string;
    account_number: string;
    account_holder: string;
    outlet_id: string | null;
    is_active: boolean;
  }) => void;
}) {
  const formId = useId();
  const [label, setLabel] = useState(editing?.label ?? "");
  const [bankName, setBankName] = useState(editing?.bank_name ?? "");
  const [accountNumber, setAccountNumber] = useState(
    editing?.account_number ?? "",
  );
  const [accountHolder, setAccountHolder] = useState(
    editing?.account_holder ?? "",
  );
  const [outletId, setOutletId] = useState(editing?.outlet_id ?? "");
  const [isActive, setIsActive] = useState(editing?.is_active ?? true);

  return (
    <Modal
      open={open}
      title={editing ? "Edit Rekening Penerimaan" : "Tambah Rekening Penerimaan"}
      size="md"
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({
            label,
            bank_name: bankName,
            account_number: accountNumber,
            account_holder: accountHolder,
            outlet_id: outletId || null,
            is_active: isActive,
          });
        }}
        className="space-y-3"
      >
        <div>
          <label htmlFor={`${formId}-label`} className="label mb-1 block">
            Label Rekening
          </label>
          <input
            id={`${formId}-label`}
            className="input"
            required
            maxLength={100}
            placeholder="Contoh: BCA Tangsel"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`${formId}-bank`} className="label mb-1 block">
              Nama Bank
            </label>
            <input
              id={`${formId}-bank`}
              className="input"
              required
              maxLength={60}
              placeholder="BCA / Mandiri / BRI"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor={`${formId}-number`} className="label mb-1 block">
              Nomor Rekening
            </label>
            <input
              id={`${formId}-number`}
              className="input tabular-nums"
              required
              maxLength={60}
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label htmlFor={`${formId}-holder`} className="label mb-1 block">
            Atas Nama
          </label>
          <input
            id={`${formId}-holder`}
            className="input"
            required
            maxLength={120}
            value={accountHolder}
            onChange={(e) => setAccountHolder(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor={`${formId}-outlet`} className="label mb-1 block">
            Khusus Outlet (opsional)
          </label>
          <select
            id={`${formId}-outlet`}
            className="input"
            value={outletId}
            onChange={(e) => setOutletId(e.target.value)}
          >
            <option value="">Semua Outlet / Rekening Pusat</option>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="accent-brand"
          />
          Rekening aktif
        </label>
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

function TransferCard({
  row,
  role,
  isDupRef,
  isDupPhoto,
  busy,
  onOpenLightbox,
  onEdit,
  onDelete,
  onVerify,
  onFlagIssue,
}: {
  row: TransferProofRecord;
  role: "super_admin" | "kasir";
  isDupRef: boolean;
  isDupPhoto: boolean;
  busy: boolean;
  onOpenLightbox: (files: TransferProofFile[], index: number, title: string) => void;
  onEdit: (row: TransferProofRecord) => void;
  onDelete: (row: TransferProofRecord) => void;
  onVerify: (row: TransferProofRecord, status: "verified" | "pending") => void;
  onFlagIssue: (row: TransferProofRecord) => void;
}) {
  const files = row.transfer_proof_files ?? [];
  const tfFile = files.find((f) => f.file_kind === "transfer_proof") ?? null;
  const rcFile = files.find((f) => f.file_kind === "pos_receipt") ?? null;
  const shFile = files.find((f) => f.file_kind === "shipping_receipt") ?? null;
  const orderedFiles = [
    ...(tfFile ? [tfFile] : []),
    ...(rcFile ? [rcFile] : []),
    ...(shFile ? [shFile] : []),
  ];
  const showThirdSlot =
    Boolean(shFile) ||
    row.order_source === "whatsapp" ||
    row.actual_shipping_fee !== null ||
    Boolean(row.courier_name || row.tracking_number);
  const shippingDiff = getShippingDifference(row);
  const match = getTransferMatch(row);
  const displayReference =
    row.reference_number &&
    (!row.receipt_number ||
      row.reference_number.trim().toLowerCase() !==
        row.receipt_number.trim().toLowerCase())
      ? row.reference_number
      : null;
  const canEdit = role === "super_admin" || row.status !== "verified";
  const canDelete = role === "super_admin" || row.status === "pending";
  const isLocked = role === "kasir" && row.status === "verified";
  const title = row.receipt_number
    ? `Struk ${row.receipt_number}`
    : `${TRANSFER_SOURCE_LABELS[row.order_source]} · ${formatIDR(row.transfer_amount)}`;

  return (
    <article className="card flex flex-col gap-3 p-3.5">
      {/* Thumbnail 2 atau 3 Foto */}
      <div
        className={cn(
          "grid gap-2",
          showThirdSlot ? "grid-cols-3" : "grid-cols-2",
        )}
      >
        {tfFile ? (
          <button
            type="button"
            onClick={() => onOpenLightbox(orderedFiles, 0, title)}
            className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-100 text-left dark:bg-slate-900"
            aria-label={`Lihat bukti transfer ${title}`}
          >
            <img
              src={transferFileUrl(tfFile.id)}
              alt={`Bukti transfer ${title}`}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
              loading="lazy"
            />
            <span className="absolute bottom-1.5 left-1.5 rounded-lg bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              Bukti
            </span>
          </button>
        ) : (
          <div
            className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl bg-slate-50/90 text-[11px] dark:bg-slate-800/45"
            style={{ color: "var(--muted)" }}
          >
            <Landmark size={18} aria-hidden />
            <span>Belum ada foto</span>
          </div>
        )}

        {rcFile ? (
          <button
            type="button"
            onClick={() =>
              onOpenLightbox(orderedFiles, tfFile ? 1 : 0, title)
            }
            className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-100 text-left dark:bg-slate-900"
            aria-label={`Lihat struk POS ${title}`}
          >
            <img
              src={transferFileUrl(rcFile.id)}
              alt={`Struk POS ${title}`}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
              loading="lazy"
            />
            <span className="absolute bottom-1.5 left-1.5 rounded-lg bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              Struk
            </span>
          </button>
        ) : (
          <div
            className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl bg-slate-50/90 text-[11px] dark:bg-slate-800/45"
            style={{ color: "var(--muted)" }}
          >
            <ReceiptText size={18} aria-hidden />
            <span>Struk belum ada</span>
          </div>
        )}

        {showThirdSlot &&
          (shFile ? (
            <button
              type="button"
              onClick={() =>
                onOpenLightbox(
                  orderedFiles,
                  (tfFile ? 1 : 0) + (rcFile ? 1 : 0),
                  title,
                )
              }
              className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-100 text-left dark:bg-slate-900"
              aria-label={`Lihat struk ekspedisi ${title}`}
            >
              <img
                src={transferFileUrl(shFile.id)}
                alt={`Struk ekspedisi ${title}`}
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                loading="lazy"
              />
              <span className="absolute bottom-1.5 left-1.5 rounded-lg bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                Resi
              </span>
            </button>
          ) : (
            <div
              className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl bg-slate-50/90 px-1 text-center text-[11px] dark:bg-slate-800/45"
              style={{ color: "var(--muted)" }}
            >
              <Truck size={18} aria-hidden />
              <span>Resi belum ada</span>
            </div>
          ))}
      </div>

      {/* Header Status & Sumber */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="badge text-[11px]">
            {TRANSFER_SOURCE_LABELS[row.order_source]}
          </span>
          {role === "super_admin" && row.outlets?.name && (
            <span className="badge text-[11px]">{row.outlets.name}</span>
          )}
        </div>
        <TransferStatusIndicator status={row.status} />
      </div>

      {(isDupRef || isDupPhoto) && (
        <div className="flex items-start gap-1.5 rounded-xl bg-red-50/90 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:bg-red-950/35 dark:text-red-300">
          <AlertTriangle
            size={14}
            className="mt-0.5 shrink-0 text-red-600 dark:text-red-400"
            aria-hidden
          />
          <span>
            Potensi duplikat:{" "}
            {[
              isDupPhoto ? "foto sama" : "",
              isDupRef ? "no. referensi sama" : "",
            ]
              .filter(Boolean)
              .join(" & ")}
          </span>
        </div>
      )}

      {/* Nominal & Meta */}
      <div className="space-y-1">
        <div className="text-lg font-bold tabular-nums text-[color:var(--fg)]">
          {formatIDR(row.transfer_amount)}
        </div>
        <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
          {formatDateKeyID(row.transfer_date)}
          {row.transfer_time ? ` · ${row.transfer_time} WIB` : ""}
          {row.transfer_bank_accounts
            ? ` · ${row.transfer_bank_accounts.label}`
            : ""}
        </div>
        {(row.sender_name || row.sender_bank || displayReference) && (
          <div className="text-xs truncate" style={{ color: "var(--muted)" }}>
            {[row.sender_name, row.sender_bank, displayReference]
              .filter(Boolean)
              .join(" · ")}
          </div>
        )}
      </div>

      {/* Breakdown Belanja / Ongkir / Selisih */}
      <div className="space-y-1 rounded-xl bg-slate-50/90 px-3 py-2 text-xs tabular-nums dark:bg-slate-800/45">
        <div className="flex items-center justify-between gap-2">
          <span style={{ color: "var(--muted)" }}>
            Belanja POS {row.receipt_number ? `(${row.receipt_number})` : ""}
          </span>
          <span className="font-semibold text-[color:var(--fg)]">
            {row.order_amount > 0 ? formatIDR(row.order_amount) : "-"}
          </span>
        </div>
        {(row.shipping_fee > 0 || row.actual_shipping_fee !== null) && (
          <div className="flex items-center justify-between gap-2">
            <span style={{ color: "var(--muted)" }}>Ongkir Customer</span>
            <span className="font-semibold text-[color:var(--fg)]">
              {formatIDR(row.shipping_fee)}
            </span>
          </div>
        )}
        {(row.actual_shipping_fee !== null ||
          row.courier_name ||
          row.tracking_number) && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate" style={{ color: "var(--muted)" }}>
                Ongkir Aktual
                {row.courier_name || row.tracking_number
                  ? ` (${[row.courier_name, row.tracking_number].filter(Boolean).join(" · ")})`
                  : ""}
              </span>
              <span className="shrink-0 font-semibold text-[color:var(--fg)]">
                {row.actual_shipping_fee !== null
                  ? formatIDR(row.actual_shipping_fee)
                  : "-"}
              </span>
            </div>
            {shippingDiff.state !== "no_actual_shipping" && (
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>Selisih Ongkir</span>
                <span
                  className={cn(
                    "font-semibold",
                    shippingDiff.state === "shortfall"
                      ? "text-red-600 dark:text-red-400"
                      : "text-emerald-700 dark:text-emerald-300",
                  )}
                >
                  {shippingDiff.state === "matched"
                    ? "Pas"
                    : shippingDiff.state === "surplus"
                      ? `Lebih +${formatIDR(shippingDiff.difference)}`
                      : `Kurang -${formatIDR(Math.abs(shippingDiff.difference))}`}
                </span>
              </div>
            )}
          </>
        )}
        {match.state !== "no_receipt_total" && (
          <div
            className="flex items-center justify-between gap-2 border-t pt-1"
            style={{ borderColor: "var(--border)" }}
          >
            <span style={{ color: "var(--muted)" }}>Cek Nominal</span>
            <span
              className={cn(
                "font-semibold",
                match.state === "matched"
                  ? "text-emerald-700 dark:text-emerald-300"
                  : match.state === "underpaid"
                    ? "text-red-600 dark:text-red-400"
                    : "text-amber-700 dark:text-amber-300",
              )}
            >
              {match.state === "matched"
                ? "Pas"
                : match.state === "underpaid"
                  ? `Kurang ${formatIDR(Math.abs(match.difference))}`
                  : `Lebih ${formatIDR(match.difference)}`}
            </span>
          </div>
        )}
      </div>

      {Array.isArray(row.receipt_items) && row.receipt_items.length > 0 && (
        <details className="rounded-xl bg-slate-50/90 px-3 py-2 text-xs dark:bg-slate-800/45">
          <summary className="cursor-pointer font-semibold text-[color:var(--fg)]">
            Item Struk ({row.receipt_items.length})
          </summary>
          <ul className="mt-1.5 space-y-1 tabular-nums">
            {row.receipt_items.map((it, idx) => {
              const discount = getReceiptItemDiscount(it);
              return (
                <li key={idx} className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate">
                    {it.qty}× {it.name}
                  </span>
                  <span className="flex shrink-0 items-baseline gap-1.5">
                    {discount > 0 && (
                      <span
                        className="text-[11px] line-through"
                        style={{ color: "var(--muted)" }}
                      >
                        {formatIDR(it.qty * it.unit_price)}
                      </span>
                    )}
                    <span className="font-semibold text-[color:var(--fg)]">
                      {formatIDR(it.subtotal)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {row.verification_note && (
        <div className="rounded-xl bg-red-50/90 px-3 py-2 text-xs text-red-900 dark:bg-red-950/35 dark:text-red-200">
          <strong>Catatan Admin:</strong> {row.verification_note}
        </div>
      )}

      {/* Aksi */}
      <div
        className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-2.5"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {role === "super_admin" ? (
            row.status === "verified" ? (
              <button
                type="button"
                className="btn-outline h-8 px-2.5 text-xs"
                disabled={busy}
                onClick={() => onVerify(row, "pending")}
              >
                Buka Kunci
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn-primary h-8 px-2.5 text-xs"
                  disabled={busy}
                  onClick={() => onVerify(row, "verified")}
                >
                  <CheckCircle2 size={13} aria-hidden />
                  Cocok
                </button>
                <button
                  type="button"
                  className="btn-outline h-8 px-2.5 text-xs text-red-600 dark:text-red-400"
                  disabled={busy}
                  onClick={() => onFlagIssue(row)}
                >
                  Bermasalah
                </button>
              </>
            )
          ) : isLocked ? (
            <span
              className="inline-flex items-center gap-1 text-xs font-medium"
              style={{ color: "var(--muted)" }}
            >
              <Lock size={12} aria-hidden />
              Terkunci (Cocok)
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-0.5">
          {canEdit && (
            <button
              type="button"
              className="btn-ghost h-9 w-9 p-0 sm:h-8 sm:w-8"
              aria-label={`Edit bukti transfer ${title}`}
              title="Edit"
              onClick={() => onEdit(row)}
            >
              <Pencil size={14} aria-hidden />
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              className="btn-ghost h-9 w-9 p-0 text-red-600 dark:text-red-400 sm:h-8 sm:w-8"
              aria-label={`Hapus bukti transfer ${title}`}
              title="Hapus"
              onClick={() => onDelete(row)}
            >
              <Trash2 size={14} aria-hidden />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function TransfersClient({
  activeTab,
  todayWib,
  role,
  myOutletId,
  outlets,
  bankAccounts,
  bankAccountsError,
  proofs,
  proofsError,
  duplicateRefIds,
  duplicatePhotoIds,
  filter,
}: {
  activeTab: TransferTab;
  todayWib: string;
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  bankAccounts: TransferBankAccount[];
  bankAccountsError: string | null;
  proofs: TransferProofRecord[];
  proofsError: string | null;
  duplicateRefIds: string[];
  duplicatePhotoIds: string[];
  filter: TransfersFilter;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isAdmin = role === "super_admin";
  const [visibleTab, setVisibleTab] = useState<TransferTab>(activeTab);
  const [draftFilter, setDraftFilter] = useState<TransfersFilter>(filter);
  const [statusPill, setStatusPill] = useState<"all" | TransferStatus>(
    filter.status,
  );
  const [sourcePill, setSourcePill] = useState<"all" | "pos" | "whatsapp">(
    filter.source,
  );
  const [bankFilter, setBankFilter] = useState(filter.bank);
  const [searchQuery, setSearchQuery] = useState(filter.q);
  const [filterPending, startFilterTransition] = useTransition();
  const [busy, startTransition] = useTransition();

  const [formState, setFormState] = useState<{
    open: boolean;
    editing: TransferProofRecord | null;
    seq: number;
  }>({ open: false, editing: null, seq: 0 });
  const [deletingProof, setDeletingProof] =
    useState<TransferProofRecord | null>(null);
  const [flaggingProof, setFlaggingProof] =
    useState<TransferProofRecord | null>(null);
  const [lightbox, setLightbox] = useState<{
    files: TransferProofFile[];
    index: number;
    title: string;
  } | null>(null);

  const [bankModal, setBankModal] = useState<{
    open: boolean;
    editing: TransferBankAccount | null;
    seq: number;
  }>({ open: false, editing: null, seq: 0 });
  const [deletingBank, setDeletingBank] = useState<TransferBankAccount | null>(
    null,
  );

  useEffect(() => {
    setVisibleTab(activeTab);
  }, [activeTab]);

  useEffect(() => {
    setDraftFilter(filter);
  }, [filter]);

  const dupRefSet = useMemo(() => new Set(duplicateRefIds), [duplicateRefIds]);
  const dupPhotoSet = useMemo(
    () => new Set(duplicatePhotoIds),
    [duplicatePhotoIds],
  );

  const summary = useMemo(() => summarizeTransferProofs(proofs), [proofs]);
  const filteredProofs = useMemo(
    () =>
      filterTransferProofs(proofs, {
        status: statusPill,
        source: sourcePill,
        bankAccountId: bankFilter,
        query: searchQuery,
      }),
    [proofs, statusPill, sourcePill, bankFilter, searchQuery],
  );
  const dailyRecap = useMemo(() => buildDailyRecap(proofs), [proofs]);
  const bankRecap = useMemo(() => buildBankRecap(proofs), [proofs]);

  function buildParams(nextFilter: TransfersFilter, tab: TransferTab = activeTab) {
    const next = new URLSearchParams();
    copyPersistentUrlParams(searchParams, next);
    if (tab !== "list") next.set("tab", tab);
    if (tab !== "accounts") {
      next.set("from", nextFilter.from);
      next.set("to", nextFilter.to);
      if (isAdmin && nextFilter.outlet) next.set("outlet", nextFilter.outlet);
    }
    setScopedFilterParams("transfers", next, {
      tab,
      from: nextFilter.from,
      to: nextFilter.to,
      outlet: nextFilter.outlet,
    });
    return next;
  }

  function switchTab(nextTab: TransferTab) {
    setVisibleTab(nextTab);
    const next = buildParams(filter, nextTab);
    startFilterTransition(() => router.push(`/transfers${queryString(next)}`));
  }

  function applyFilter(nextFilter = draftFilter) {
    const next = buildParams(nextFilter);
    startFilterTransition(() => router.push(`/transfers${queryString(next)}`));
  }

  function clearFilter() {
    const defaultFilter: TransfersFilter = {
      from: daysAgoWIBKey(6),
      to: todayWIBKey(),
      outlet: "",
      bank: "",
      source: "all",
      status: "all",
      q: "",
    };
    setDraftFilter(defaultFilter);
    setStatusPill("all");
    setSourcePill("all");
    setBankFilter("");
    setSearchQuery("");
    const next = new URLSearchParams();
    copyPersistentUrlParams(searchParams, next);
    clearScopedFilterParams("transfers", next);
    startFilterTransition(() => router.push(`/transfers${queryString(next)}`));
  }

  function isPresetActive(preset: StandardDatePresetKey) {
    return isDatePresetActive(filter, preset);
  }

  function setRangePreset(preset: StandardDatePresetKey) {
    const range = getDatePresetRange(preset);
    const nextFilter = { ...filter, from: range.from, to: range.to };
    setDraftFilter(nextFilter);
    applyFilter(nextFilter);
  }

  function handleQuickVerify(
    row: TransferProofRecord,
    status: "verified" | "pending",
  ) {
    startTransition(async () => {
      const res = await verifyTransferProof(row.id, { status });
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        status === "verified" ? "Transfer ditandai Cocok & dikunci" : "Kunci dibuka kembali",
        "success",
      );
      router.refresh();
    });
  }

  function handleFlagIssue(note: string) {
    if (!flaggingProof) return;
    startTransition(async () => {
      const res = await verifyTransferProof(flaggingProof.id, {
        status: "issue",
        verification_note: note,
      });
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Transfer ditandai Bermasalah", "success");
      setFlaggingProof(null);
      router.refresh();
    });
  }

  function handleConfirmDeleteProof() {
    if (!deletingProof) return;
    startTransition(async () => {
      const res = await deleteTransferProof(deletingProof.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Bukti transfer dihapus", "success");
      setDeletingProof(null);
      router.refresh();
    });
  }

  function handleSaveBank(payload: {
    label: string;
    bank_name: string;
    account_number: string;
    account_holder: string;
    outlet_id: string | null;
    is_active: boolean;
  }) {
    startTransition(async () => {
      const res = bankModal.editing
        ? await updateBankAccount(bankModal.editing.id, payload)
        : await createBankAccount(payload);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        bankModal.editing ? "Rekening diperbarui" : "Rekening ditambahkan",
        "success",
      );
      setBankModal((prev) => ({ ...prev, open: false, editing: null }));
      router.refresh();
    });
  }

  function handleToggleBank(acc: TransferBankAccount) {
    startTransition(async () => {
      const res = await toggleBankAccountActive(acc.id, !acc.is_active);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Status rekening diperbarui", "success");
      router.refresh();
    });
  }

  function handleConfirmDeleteBank() {
    if (!deletingBank) return;
    startTransition(async () => {
      const res = await deleteBankAccount(deletingBank.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Rekening dihapus", "success");
      setDeletingBank(null);
      router.refresh();
    });
  }

  const tabs: Array<{ key: TransferTab; label: string; icon: typeof ListChecks }> = [
    { key: "list", label: "Daftar Transfer", icon: ListChecks },
    { key: "recap", label: "Rekap Harian", icon: CalendarCheck },
    ...(isAdmin
      ? [{ key: "accounts" as const, label: "Master Rekening", icon: Landmark }]
      : []),
  ];

  const hasLocalFilters =
    statusPill !== "all" ||
    sourcePill !== "all" ||
    Boolean(bankFilter) ||
    Boolean(searchQuery.trim());

  const hasActiveServerFilter =
    filter.from !== daysAgoWIBKey(6) ||
    filter.to !== todayWIBKey() ||
    Boolean(filter.outlet);

  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet;

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Bukti Transfer
            </h1>
            <p
              className="mt-0.5 text-xs sm:text-sm"
              style={{ color: "var(--muted)" }}
            >
              Arsip bukti transfer POS &amp; WhatsApp, baca otomatis struk, dan verifikasi mutasi.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <RefreshButton />
            {visibleTab === "accounts" && isAdmin ? (
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  setBankModal((prev) => ({
                    open: true,
                    editing: null,
                    seq: prev.seq + 1,
                  }))
                }
              >
                <Plus size={16} aria-hidden /> Tambah Rekening
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary"
                disabled={role === "kasir" && !myOutletId}
                onClick={() =>
                  setFormState((prev) => ({
                    open: true,
                    editing: null,
                    seq: prev.seq + 1,
                  }))
                }
              >
                <Plus size={16} aria-hidden /> Catat Transfer
              </button>
            )}
          </div>
        </div>

        <div
          className="inline-flex flex-wrap gap-0.5 rounded-xl border p-1"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--card)",
          }}
          role="tablist"
          aria-label="Menu Bukti Transfer"
        >
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = visibleTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                  active
                    ? "bg-brand text-white"
                    : "text-slate-700 hover:bg-[var(--hover)] dark:text-slate-300",
                )}
                onClick={() => switchTab(item.key)}
              >
                <Icon size={15} aria-hidden />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {visibleTab !== "accounts" && (
        <FilterBar
          title="Filter"
          from={filter.from}
          to={filter.to}
          presets={STANDARD_DATE_PRESETS}
          isPresetActive={isPresetActive}
          onSelectPreset={setRangePreset}
          activeChips={
            isAdmin && filter.outlet
              ? ([
                  {
                    key: "outlet",
                    label: "Outlet",
                    value:
                      outlets.find((o) => o.id === filter.outlet)?.name ??
                      "Terpilih",
                    onRemove: () => {
                      const nextFilter = { ...filter, outlet: "" };
                      setDraftFilter(nextFilter);
                      applyFilter(nextFilter);
                    },
                  },
                ] satisfies ActiveFilterChip[])
              : []
          }
          hasDraftChanges={hasDraftChanges}
          showReset={hasActiveServerFilter || hasDraftChanges}
          loading={filterPending}
          applyDisabled={isDateRangeInvalid(draftFilter.from, draftFilter.to)}
          onApply={() => applyFilter()}
          onReset={clearFilter}
          extraHeaderBadge={
            filter.rangeWasReversed ? (
              <span className="badge">Rentang tanggal disesuaikan</span>
            ) : undefined
          }
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            <DateRangePicker
              from={draftFilter.from}
              to={draftFilter.to}
              onFromChange={(val) =>
                setDraftFilter((cur) => ({ ...cur, from: val }))
              }
              onToChange={(val) =>
                setDraftFilter((cur) => ({ ...cur, to: val }))
              }
            />
            {isAdmin && (
              <div>
                <label htmlFor="tf-filter-outlet" className="label">
                  Outlet
                </label>
                <select
                  id="tf-filter-outlet"
                  className="input"
                  value={draftFilter.outlet}
                  onChange={(e) =>
                    setDraftFilter((cur) => ({
                      ...cur,
                      outlet: e.target.value,
                    }))
                  }
                >
                  <option value="">Semua Outlet</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </FilterBar>
      )}

      {visibleTab === "accounts" ? (
        bankAccountsError ? (
          <ErrorState
            title="Gagal memuat master rekening"
            message={bankAccountsError}
            onRetry={() => router.refresh()}
          />
        ) : bankAccounts.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="Belum ada rekening penerimaan"
            description="Tambahkan rekening bank (mis. BCA Tangsel) agar DeepSeek dapat mencocokkan tujuan transfer otomatis."
            action={
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  setBankModal((prev) => ({
                    open: true,
                    editing: null,
                    seq: prev.seq + 1,
                  }))
                }
              >
                <Plus size={15} aria-hidden /> Tambah Rekening
              </button>
            }
          />
        ) : (
          <div className="space-y-3">
            <div className="space-y-2.5 sm:hidden">
              {bankAccounts.map((acc) => (
                <div key={acc.id} className="card space-y-2 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm">{acc.label}</div>
                      <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                        {acc.bank_name} · {acc.account_number}
                      </div>
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        a.n. {acc.account_holder}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0">
                      <span
                        className={cn(
                          "h-2 w-2 rounded-full",
                          acc.is_active
                            ? "bg-emerald-500"
                            : "bg-slate-400 dark:bg-slate-500",
                        )}
                        aria-hidden
                      />
                      {acc.is_active ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>
                  <div
                    className="flex items-center justify-between gap-2 border-t pt-2"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <button
                      type="button"
                      className="btn-outline h-8 px-2.5 text-xs"
                      disabled={busy}
                      onClick={() => handleToggleBank(acc)}
                    >
                      {acc.is_active ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="btn-ghost h-9 w-9 p-0"
                        aria-label={`Edit rekening ${acc.label}`}
                        onClick={() =>
                          setBankModal((prev) => ({
                            open: true,
                            editing: acc,
                            seq: prev.seq + 1,
                          }))
                        }
                      >
                        <Pencil size={14} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost h-9 w-9 p-0 text-red-600 dark:text-red-400"
                        aria-label={`Hapus rekening ${acc.label}`}
                        onClick={() => setDeletingBank(acc)}
                      >
                        <Trash2 size={14} aria-hidden />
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
                    <th>Label</th>
                    <th>Bank / Nomor</th>
                    <th>Atas Nama</th>
                    <th>Outlet</th>
                    <th>Status</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {bankAccounts.map((acc) => (
                    <tr key={acc.id}>
                      <td className="font-semibold">{acc.label}</td>
                      <td className="tabular-nums">
                        {acc.bank_name} · {acc.account_number}
                      </td>
                      <td>{acc.account_holder}</td>
                      <td>{acc.outlets?.name ?? "Semua Outlet"}</td>
                      <td>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                          <span
                            className={cn(
                              "h-2 w-2 rounded-full",
                              acc.is_active
                                ? "bg-emerald-500"
                                : "bg-slate-400 dark:bg-slate-500",
                            )}
                            aria-hidden
                          />
                          {acc.is_active ? "Aktif" : "Nonaktif"}
                        </span>
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button
                          type="button"
                          className="btn-ghost h-8 px-2 text-xs"
                          disabled={busy}
                          onClick={() => handleToggleBank(acc)}
                        >
                          {acc.is_active ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        <button
                          type="button"
                          className="btn-ghost h-8 w-8 p-0"
                          aria-label={`Edit rekening ${acc.label}`}
                          onClick={() =>
                            setBankModal((prev) => ({
                              open: true,
                              editing: acc,
                              seq: prev.seq + 1,
                            }))
                          }
                        >
                          <Pencil size={14} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className="btn-ghost h-8 w-8 p-0 text-red-600 dark:text-red-400"
                          aria-label={`Hapus rekening ${acc.label}`}
                          onClick={() => setDeletingBank(acc)}
                        >
                          <Trash2 size={14} aria-hidden />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : proofsError ? (
        <ErrorState
          title="Gagal memuat bukti transfer"
          message={proofsError}
          onRetry={() => router.refresh()}
        />
      ) : visibleTab === "recap" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <TransferKpiCard
              label="Total Masuk Rekening"
              value={formatIDR(summary.totalTransferAmount)}
              subtext={`${summary.totalCount} transaksi`}
            />
            <TransferKpiCard
              label="Total Belanja POS"
              value={formatIDR(summary.totalOrderAmount)}
              subtext="cocokkan ke laporan POS"
            />
            <TransferKpiCard
              label="Total Ongkir"
              value={formatIDR(summary.totalShippingFee)}
              subtext={
                summary.actualShippingCount > 0
                  ? `Aktual ${formatIDR(summary.totalActualShippingFee)} · Selisih ${summary.shippingDifferenceTotal >= 0 ? "+" : "-"}${formatIDR(Math.abs(summary.shippingDifferenceTotal))}`
                  : "pesanan WhatsApp/kirim"
              }
            />
            <TransferKpiCard
              label="Perlu Tindak Lanjut"
              value={(summary.pendingCount + summary.issueCount).toLocaleString(
                "id-ID",
              )}
              subtext={`${summary.pendingCount} menunggu · ${summary.issueCount} bermasalah`}
              valueClassName={
                summary.issueCount > 0
                  ? "text-red-600 dark:text-red-400"
                  : undefined
              }
            />
          </div>

          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold">Rekap Harian per Outlet</h2>
            {dailyRecap.length === 0 ? (
              <EmptyState
                title="Belum ada data rekap"
                description="Catat bukti transfer pada rentang tanggal ini untuk melihat rekap harian."
              />
            ) : (
              <>
                <div className="space-y-2.5 sm:hidden">
                  {dailyRecap.map((r) => (
                    <div key={r.key} className="card space-y-2 p-3.5 text-xs tabular-nums">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold">
                            {r.outletName}
                          </div>
                          <div style={{ color: "var(--muted)" }}>
                            {formatDateKeyID(r.date)} · {r.count} trx
                          </div>
                        </div>
                        <span className="font-bold text-sm">
                          {formatIDR(r.totalTransferAmount)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50/90 p-2.5 dark:bg-slate-800/45">
                        <div>
                          <div style={{ color: "var(--muted)" }}>Belanja POS</div>
                          <div className="font-semibold">
                            {formatIDR(r.totalOrderAmount)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div style={{ color: "var(--muted)" }}>
                            Ongkir Customer
                          </div>
                          <div className="font-semibold">
                            {formatIDR(r.totalShippingFee)}
                          </div>
                        </div>
                        <div>
                          <div style={{ color: "var(--muted)" }}>
                            Ongkir Aktual
                          </div>
                          <div className="font-semibold">
                            {r.actualShippingCount > 0
                              ? formatIDR(r.totalActualShippingFee)
                              : "-"}
                          </div>
                        </div>
                        <div className="text-right">
                          <div style={{ color: "var(--muted)" }}>
                            Selisih Ongkir
                          </div>
                          {r.actualShippingCount > 0 ? (
                            <div
                              className={cn(
                                "font-semibold",
                                r.shippingDifferenceTotal < 0
                                  ? "text-red-600 dark:text-red-400"
                                  : "text-emerald-700 dark:text-emerald-300",
                              )}
                            >
                              {r.shippingDifferenceTotal >= 0 ? "+" : "-"}
                              {formatIDR(Math.abs(r.shippingDifferenceTotal))}
                            </div>
                          ) : (
                            <div className="font-semibold">-</div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden sm:block card overflow-x-auto">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Tanggal</th>
                        <th>Outlet</th>
                        <th className="text-right">Trx</th>
                        <th className="text-right">Belanja POS</th>
                        <th className="text-right">Ongkir Customer</th>
                        <th className="text-right">Ongkir Aktual</th>
                        <th className="text-right">Selisih Ongkir</th>
                        <th className="text-right">Masuk Rekening</th>
                        <th className="text-right">Status Cek</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dailyRecap.map((r) => (
                        <tr key={r.key} className="tabular-nums">
                          <td>{formatDateKeyID(r.date)}</td>
                          <td className="font-medium">{r.outletName}</td>
                          <td className="text-right">{r.count}</td>
                          <td className="text-right font-semibold">
                            {formatIDR(r.totalOrderAmount)}
                          </td>
                          <td className="text-right">
                            {formatIDR(r.totalShippingFee)}
                          </td>
                          <td className="text-right">
                            {r.actualShippingCount > 0
                              ? formatIDR(r.totalActualShippingFee)
                              : "-"}
                          </td>
                          <td className="text-right">
                            {r.actualShippingCount > 0 ? (
                              <span
                                className={cn(
                                  "font-semibold",
                                  r.shippingDifferenceTotal < 0
                                    ? "text-red-600 dark:text-red-400"
                                    : "text-emerald-700 dark:text-emerald-300",
                                )}
                              >
                                {r.shippingDifferenceTotal >= 0 ? "+" : "-"}
                                {formatIDR(Math.abs(r.shippingDifferenceTotal))}
                              </span>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td className="text-right font-bold">
                            {formatIDR(r.totalTransferAmount)}
                          </td>
                          <td className="text-right whitespace-nowrap text-xs">
                            {r.verifiedCount} cocok · {r.pendingCount} tunggu ·{" "}
                            {r.issueCount} masalah
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {bankRecap.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-sm font-semibold">
                Rekap per Rekening Penerimaan
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {bankRecap.map((b) => (
                  <div key={b.key} className="card space-y-2 p-3.5 tabular-nums">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">
                        {b.label}
                      </div>
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        {b.bankName} · {b.accountNumber} · {b.count} trx
                      </div>
                    </div>
                    <div className="text-lg font-bold">
                      {formatIDR(b.totalTransferAmount)}
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-50/90 px-2.5 py-1.5 text-xs dark:bg-slate-800/45">
                      <span className="text-emerald-700 dark:text-emerald-300">
                        Cocok: {formatIDR(b.verifiedAmount)}
                      </span>
                      <span style={{ color: "var(--muted)" }}>
                        Belum: {formatIDR(b.pendingAmount)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* 4 KPI Interaktif */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <TransferKpiCard
              label="Masuk Rekening"
              value={formatIDR(summary.totalTransferAmount)}
              subtext={`${summary.totalCount} transaksi`}
              active={statusPill === "all"}
              onClick={() => setStatusPill("all")}
            />
            <TransferKpiCard
              label="Belanja POS"
              value={formatIDR(summary.totalOrderAmount)}
              subtext={`+ Ongkir ${formatIDR(summary.totalShippingFee)}`}
            />
            <TransferKpiCard
              label="Menunggu Cek"
              value={summary.pendingCount.toLocaleString("id-ID")}
              subtext="belum diverifikasi admin"
              valueClassName={
                summary.pendingCount > 0
                  ? "text-amber-700 dark:text-amber-400"
                  : undefined
              }
              active={statusPill === "pending"}
              onClick={() =>
                setStatusPill((prev) => (prev === "pending" ? "all" : "pending"))
              }
            />
            <TransferKpiCard
              label="Bermasalah"
              value={summary.issueCount.toLocaleString("id-ID")}
              subtext={`${summary.mismatchCount} nominal selisih`}
              valueClassName={
                summary.issueCount > 0
                  ? "text-red-600 dark:text-red-400"
                  : undefined
              }
              active={statusPill === "issue"}
              onClick={() =>
                setStatusPill((prev) => (prev === "issue" ? "all" : "issue"))
              }
            />
          </div>

          {/* Filter Lokal Cepat */}
          <div className="card p-3 sm:p-3.5">
            <div className="space-y-2.5 rounded-xl bg-slate-50/90 p-2.5 sm:p-3 dark:bg-slate-800/45">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <div className="relative min-w-0 lg:col-span-2">
                  <label htmlFor="tf-search" className="sr-only">
                    Cari bukti transfer
                  </label>
                  <Search
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                    aria-hidden
                  />
                  <input
                    id="tf-search"
                    type="search"
                    className={cn("input h-9 pl-9", searchQuery && "pr-9")}
                    placeholder="Cari no. struk, referensi, resi, kurir, pengirim, item..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      aria-label="Hapus pencarian"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-[var(--hover)] dark:text-slate-400"
                    >
                      <X size={13} aria-hidden />
                    </button>
                  )}
                </div>

                <select
                  aria-label="Filter Rekening"
                  className="input h-9"
                  value={bankFilter}
                  onChange={(e) => setBankFilter(e.target.value)}
                >
                  <option value="">Semua Rekening</option>
                  {bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter Sumber Order"
                  className="input h-9"
                  value={sourcePill}
                  onChange={(e) =>
                    setSourcePill(
                      e.target.value as "all" | "pos" | "whatsapp",
                    )
                  }
                >
                  <option value="all">Semua Sumber</option>
                  <option value="pos">POS Kasir</option>
                  <option value="whatsapp">Order WhatsApp</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {(
                    [
                      { key: "all", label: "Semua" },
                      { key: "pending", label: TRANSFER_STATUS_LABELS.pending },
                      { key: "verified", label: TRANSFER_STATUS_LABELS.verified },
                      { key: "issue", label: TRANSFER_STATUS_LABELS.issue },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      aria-pressed={statusPill === pill.key}
                      onClick={() => setStatusPill(pill.key)}
                      className={cn(
                        "inline-flex h-9 sm:h-8 shrink-0 items-center rounded-xl border px-2.5 text-xs font-medium whitespace-nowrap transition-colors",
                        statusPill === pill.key
                          ? "border-brand bg-brand text-white hover:bg-brand/90"
                          : "border-[color:var(--border)] bg-transparent text-[color:var(--fg)] hover:bg-[var(--hover)]",
                      )}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
                {hasLocalFilters && (
                  <button
                    type="button"
                    className="btn-ghost h-8 px-2.5 text-xs"
                    onClick={() => {
                      setStatusPill("all");
                      setSourcePill("all");
                      setBankFilter("");
                      setSearchQuery("");
                    }}
                  >
                    <X size={13} aria-hidden /> Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          {proofs.length === 0 ? (
            <EmptyState
              icon={Landmark}
              title="Belum ada bukti transfer"
              description="Unggah foto bukti transfer dan struk POS agar DeepSeek membaca detail & item secara otomatis."
              action={
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() =>
                    setFormState((prev) => ({
                      open: true,
                      editing: null,
                      seq: prev.seq + 1,
                    }))
                  }
                >
                  <Plus size={15} aria-hidden /> Catat Transfer
                </button>
              }
            />
          ) : filteredProofs.length === 0 ? (
            <EmptyState
              icon={Search}
              title="Tidak ada hasil yang cocok"
              description="Ubah kata kunci pencarian atau reset filter status/rekening."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {filteredProofs.map((row) => (
                <TransferCard
                  key={row.id}
                  row={row}
                  role={role}
                  isDupRef={dupRefSet.has(row.id)}
                  isDupPhoto={dupPhotoSet.has(row.id)}
                  busy={busy}
                  onOpenLightbox={(files, index, title) =>
                    setLightbox({ files, index, title })
                  }
                  onEdit={(item) =>
                    setFormState((prev) => ({
                      open: true,
                      editing: item,
                      seq: prev.seq + 1,
                    }))
                  }
                  onDelete={setDeletingProof}
                  onVerify={handleQuickVerify}
                  onFlagIssue={setFlaggingProof}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {formState.open && (
        <TransferFormModal
          key={`${formState.editing?.id ?? "new"}-${formState.seq}`}
          open
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          bankAccounts={bankAccounts}
          editing={formState.editing}
          todayWib={todayWib}
          onClose={() =>
            setFormState((prev) => ({ ...prev, open: false, editing: null }))
          }
          onSaved={() => {
            setFormState((prev) => ({ ...prev, open: false, editing: null }));
            router.refresh();
          }}
        />
      )}

      <TransferLightboxModal
        state={lightbox}
        onClose={() => setLightbox(null)}
        onChangeIndex={(next) =>
          setLightbox((prev) => (prev ? { ...prev, index: next } : null))
        }
      />

      <VerifyIssueModal
        key={flaggingProof?.id ?? "issue-modal"}
        target={flaggingProof}
        busy={busy}
        onClose={() => setFlaggingProof(null)}
        onSubmit={handleFlagIssue}
      />

      <ConfirmDialog
        open={Boolean(deletingProof)}
        title="Hapus Bukti Transfer"
        message={
          <>
            Data transfer{" "}
            <b className="tabular-nums">
              {deletingProof ? formatIDR(deletingProof.transfer_amount) : ""}
            </b>{" "}
            beserta seluruh fotonya akan dihapus permanen.
          </>
        }
        busy={busy}
        onClose={() => setDeletingProof(null)}
        onConfirm={handleConfirmDeleteProof}
      />

      {isAdmin && bankModal.open && (
        <BankAccountFormModal
          key={`${bankModal.editing?.id ?? "new-bank"}-${bankModal.seq}`}
          open
          editing={bankModal.editing}
          outlets={outlets}
          busy={busy}
          onClose={() =>
            setBankModal((prev) => ({ ...prev, open: false, editing: null }))
          }
          onSubmit={handleSaveBank}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingBank)}
        title="Hapus Rekening Penerimaan"
        message={
          <>
            Rekening <b>{deletingBank?.label}</b> akan dihapus dari daftar. Data
            transfer lama tetap aman.
          </>
        }
        busy={busy}
        onClose={() => setDeletingBank(null)}
        onConfirm={handleConfirmDeleteBank}
      />

      <BackToTop />
    </div>
  );
}
