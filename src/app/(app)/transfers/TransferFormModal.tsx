/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Loader2,
  Plus,
  ReceiptText,
  Sparkles,
  Store,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { toast } from "@/components/Toast";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { compressEvidenceImage } from "@/lib/imageCompress";
import {
  mergeExtractedTransferIntoForm,
  type ExtractedTransferDraft,
} from "@/lib/transferExtract";
import { cn, formatIDR } from "@/lib/utils";
import {
  createTransferProof,
  updateTransferProof,
  type TransferProofInput,
} from "./actions";
import {
  getReceiptItemDiscount,
  getShippingDifference,
  getTransferMatch,
  transferFileUrl,
  updateReceiptItemRow,
  type TransferBankAccount,
  type TransferOrderSource,
  type TransferProofRecord,
  type TransferReceiptItem,
} from "./transferData";

type Option = { id: string; name: string };

type LocalShot = {
  file: File;
  previewUrl: string;
};

type ItemRow = TransferReceiptItem & { key: string };

type ExtractSummaryState = {
  filledLabels: string[];
  skippedLabels: string[];
  confidence: "high" | "medium" | "low";
  warning: string | null;
  unmatchedBank: string | null;
};

function onlyDigits(val: string) {
  return val.replace(/\D/g, "");
}

function formatNum(val: string | number) {
  const digits = onlyDigits(String(val));
  return digits ? Number(digits).toLocaleString("id-ID") : "";
}

function parseNum(val: string) {
  const digits = onlyDigits(val);
  return digits ? Number(digits) : 0;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function RupiahInput({
  id,
  value,
  onChange,
  disabled = false,
  placeholder = "0",
}: {
  id: string;
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <div
      className={cn(
        "flex h-10 w-full overflow-hidden rounded-xl border focus-within:border-brand focus-within:ring-2 focus-within:ring-red-100 dark:focus-within:ring-red-900/30",
        disabled && "opacity-60",
      )}
      style={{
        backgroundColor: "var(--card)",
        borderColor: "var(--border)",
        color: "var(--fg)",
      }}
    >
      <span
        className="flex shrink-0 items-center border-r px-2.5 text-xs font-semibold sm:px-3 sm:text-sm"
        style={{ borderColor: "var(--border)", color: "var(--muted)" }}
      >
        Rp
      </span>
      <input
        id={id}
        className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-base tabular-nums outline-none sm:px-3 sm:text-sm"
        inputMode="numeric"
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(formatNum(e.target.value))}
      />
    </div>
  );
}

export function TransferFormModal({
  open,
  role,
  myOutletId,
  outlets,
  bankAccounts,
  editing,
  todayWib,
  onClose,
  onSaved,
}: {
  open: boolean;
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  bankAccounts: TransferBankAccount[];
  editing: TransferProofRecord | null;
  todayWib: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const formId = useId();
  const transferInputRef = useRef<HTMLInputElement>(null);
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const shippingInputRef = useRef<HTMLInputElement>(null);
  const extractAbortRef = useRef<AbortController | null>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());

  const existingFiles = editing?.transfer_proof_files ?? [];
  const existingTransferFile =
    existingFiles.find((f) => f.file_kind === "transfer_proof") ?? null;
  const existingReceiptFile =
    existingFiles.find((f) => f.file_kind === "pos_receipt") ?? null;
  const existingShippingFile =
    existingFiles.find((f) => f.file_kind === "shipping_receipt") ?? null;

  const activeBanks = bankAccounts.filter(
    (b) => b.is_active || b.id === editing?.bank_account_id,
  );
  const defaultBank =
    editing?.bank_account_id ??
    activeBanks.find((b) => role === "kasir" && b.outlet_id === myOutletId)
      ?.id ??
    (activeBanks.length === 1 ? activeBanks[0].id : "");

  const initialOutlet =
    role === "kasir"
      ? (myOutletId ?? "")
      : (editing?.outlet_id ?? outlets[0]?.id ?? "");
  const initialSource: TransferOrderSource = editing?.order_source ?? "pos";
  const initialDate = editing?.transfer_date ?? todayWib;
  const initialTime = editing?.transfer_time ?? "";
  const initialTransferAmount = editing
    ? formatNum(editing.transfer_amount)
    : "";
  const initialOrderAmount =
    editing && editing.order_amount > 0 ? formatNum(editing.order_amount) : "";
  const initialShippingFee =
    editing && editing.shipping_fee > 0 ? formatNum(editing.shipping_fee) : "";
  const initialActualShippingFee =
    editing &&
    editing.actual_shipping_fee !== null &&
    editing.actual_shipping_fee !== undefined
      ? editing.actual_shipping_fee === 0
        ? "0"
        : formatNum(editing.actual_shipping_fee)
      : "";
  const initialCourierName = editing?.courier_name ?? "";
  const initialTrackingNumber = editing?.tracking_number ?? "";
  const initialSenderName = editing?.sender_name ?? "";
  const initialSenderBank = editing?.sender_bank ?? "";
  const initialRefNumber = editing?.reference_number ?? "";
  const initialReceiptNumber = editing?.receipt_number ?? "";
  const initialNotes = editing?.notes ?? "";

  const [savedProofId, setSavedProofId] = useState<string | null>(
    editing?.id ?? null,
  );
  const [outletId, setOutletId] = useState(initialOutlet);
  const [bankAccountId, setBankAccountId] = useState(defaultBank);
  const [orderSource, setOrderSource] =
    useState<TransferOrderSource>(initialSource);
  const [transferDate, setTransferDate] = useState(initialDate);
  const [transferTime, setTransferTime] = useState(initialTime);
  const [transferAmount, setTransferAmount] = useState(initialTransferAmount);
  const [orderAmount, setOrderAmount] = useState(initialOrderAmount);
  const [shippingFee, setShippingFee] = useState(initialShippingFee);
  const [actualShippingFee, setActualShippingFee] = useState(
    initialActualShippingFee,
  );
  const [courierName, setCourierName] = useState(initialCourierName);
  const [trackingNumber, setTrackingNumber] = useState(initialTrackingNumber);
  const [posHasShipping, setPosHasShipping] = useState(() =>
    Boolean(
      existingShippingFile ||
        initialActualShippingFee ||
        initialCourierName ||
        initialTrackingNumber,
    ),
  );
  const [senderName, setSenderName] = useState(initialSenderName);
  const [senderBank, setSenderBank] = useState(initialSenderBank);
  const [referenceNumber, setReferenceNumber] = useState(initialRefNumber);
  const [receiptNumber, setReceiptNumber] = useState(initialReceiptNumber);
  const [receiptItems, setReceiptItems] = useState<ItemRow[]>(() =>
    (editing?.receipt_items ?? []).map((it, idx) => ({
      ...it,
      key: `init-${idx}`,
    })),
  );
  const [notes, setNotes] = useState(initialNotes);

  const [newTransferShot, setNewTransferShot] = useState<LocalShot | null>(
    null,
  );
  const [newReceiptShot, setNewReceiptShot] = useState<LocalShot | null>(null);
  const [newShippingShot, setNewShippingShot] = useState<LocalShot | null>(
    null,
  );
  const [compressingKind, setCompressingKind] = useState<
    "transfer_proof" | "pos_receipt" | "shipping_receipt" | null
  >(null);
  const [extracting, setExtracting] = useState(false);
  const [lastExtracted, setLastExtracted] =
    useState<ExtractedTransferDraft | null>(null);
  const [extractSummary, setExtractSummary] =
    useState<ExtractSummaryState | null>(null);
  const [dupWarningHint, setDupWarningHint] = useState<string | null>(null);
  const [dateTouched, setDateTouched] = useState(() => Boolean(editing));
  const [sourceTouched, setSourceTouched] = useState(() => Boolean(editing));
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const formSnapshotRef = useRef({
    bankAccountId: defaultBank,
    orderSource: initialSource,
    transferDate: initialDate,
    transferTime: initialTime,
    transferAmount: initialTransferAmount,
    orderAmount: initialOrderAmount,
    shippingFee: initialShippingFee,
    actualShippingFee: initialActualShippingFee,
    courierName: initialCourierName,
    trackingNumber: initialTrackingNumber,
    senderName: initialSenderName,
    senderBank: initialSenderBank,
    referenceNumber: initialRefNumber,
    receiptNumber: initialReceiptNumber,
    receiptItems: (editing?.receipt_items ?? []) as TransferReceiptItem[],
    notes: initialNotes,
    dateTouched: Boolean(editing),
    sourceTouched: Boolean(editing),
  });

  useEffect(() => {
    formSnapshotRef.current = {
      bankAccountId,
      orderSource,
      transferDate,
      transferTime,
      transferAmount,
      orderAmount,
      shippingFee,
      actualShippingFee,
      courierName,
      trackingNumber,
      senderName,
      senderBank,
      referenceNumber,
      receiptNumber,
      receiptItems: receiptItems.map((it) => ({
        name: it.name,
        qty: it.qty,
        unit_price: it.unit_price,
        subtotal: it.subtotal,
      })),
      notes,
      dateTouched,
      sourceTouched,
    };
  }, [
    bankAccountId,
    orderSource,
    transferDate,
    transferTime,
    transferAmount,
    orderAmount,
    shippingFee,
    actualShippingFee,
    courierName,
    trackingNumber,
    senderName,
    senderBank,
    referenceNumber,
    receiptNumber,
    receiptItems,
    notes,
    dateTouched,
    sourceTouched,
  ]);

  useEffect(() => {
    const previewUrls = previewUrlsRef.current;
    return () => {
      extractAbortRef.current?.abort();
      for (const url of previewUrls) URL.revokeObjectURL(url);
      previewUrls.clear();
    };
  }, []);

  const hasTransferPhoto = Boolean(newTransferShot || existingTransferFile);
  const hasReceiptPhoto = Boolean(newReceiptShot || existingReceiptFile);
  const hasShippingPhoto = Boolean(newShippingShot || existingShippingFile);
  const showShippingSection =
    orderSource === "whatsapp" ||
    posHasShipping ||
    Boolean(
      hasShippingPhoto ||
        actualShippingFee.trim() ||
        courierName.trim() ||
        trackingNumber.trim(),
    );
  const canExtract = hasTransferPhoto || hasReceiptPhoto || hasShippingPhoto;
  const busy = saving || extracting || Boolean(compressingKind);

  const isDirty =
    outletId !== initialOutlet ||
    bankAccountId !== defaultBank ||
    orderSource !== initialSource ||
    transferDate !== initialDate ||
    transferTime !== initialTime ||
    transferAmount !== initialTransferAmount ||
    orderAmount !== initialOrderAmount ||
    shippingFee !== initialShippingFee ||
    actualShippingFee !== initialActualShippingFee ||
    courierName !== initialCourierName ||
    trackingNumber !== initialTrackingNumber ||
    senderName !== initialSenderName ||
    senderBank !== initialSenderBank ||
    referenceNumber !== initialRefNumber ||
    receiptNumber !== initialReceiptNumber ||
    notes !== initialNotes ||
    Boolean(newTransferShot) ||
    Boolean(newReceiptShot) ||
    Boolean(newShippingShot);

  const match = getTransferMatch({
    transfer_amount: parseNum(transferAmount),
    order_amount: parseNum(orderAmount),
    shipping_fee: parseNum(shippingFee),
  });
  const shippingDiff = getShippingDifference({
    shipping_fee: parseNum(shippingFee),
    actual_shipping_fee:
      actualShippingFee.trim() === "" ? null : parseNum(actualShippingFee),
  });

  const canFillShippingFromDiff =
    match.state === "overpaid" && parseNum(shippingFee) === 0;

  function requestClose() {
    if (busy) return;
    if (isDirty && !savedProofId) {
      setConfirmDiscard(true);
      return;
    }
    if (savedProofId && !editing) {
      // Baris baru sudah sempat tersimpan tetapi upload foto gagal sebelumnya
      onSaved();
      return;
    }
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }

  async function handlePickPhoto(
    e: React.ChangeEvent<HTMLInputElement>,
    kind: "transfer_proof" | "pos_receipt" | "shipping_receipt",
  ) {
    const rawFile = e.target.files?.[0];
    e.target.value = "";
    if (!rawFile) return;

    setCompressingKind(kind);
    try {
      const compressed = await compressEvidenceImage(rawFile);
      const previewUrl = URL.createObjectURL(compressed);
      previewUrlsRef.current.add(previewUrl);
      if (kind === "transfer_proof") {
        setNewTransferShot((prev) => {
          if (prev) {
            URL.revokeObjectURL(prev.previewUrl);
            previewUrlsRef.current.delete(prev.previewUrl);
          }
          return { file: compressed, previewUrl };
        });
      } else if (kind === "pos_receipt") {
        setNewReceiptShot((prev) => {
          if (prev) {
            URL.revokeObjectURL(prev.previewUrl);
            previewUrlsRef.current.delete(prev.previewUrl);
          }
          return { file: compressed, previewUrl };
        });
      } else {
        setNewShippingShot((prev) => {
          if (prev) {
            URL.revokeObjectURL(prev.previewUrl);
            previewUrlsRef.current.delete(prev.previewUrl);
          }
          return { file: compressed, previewUrl };
        });
        setPosHasShipping(true);
      }
      setLastExtracted(null);
      setExtractSummary(null);
      setDupWarningHint(null);
    } catch (err: unknown) {
      toast(
        err instanceof Error ? err.message : "Gagal memproses foto",
        "error",
      );
    } finally {
      setCompressingKind(null);
    }
  }

  function clearLocalShot(
    kind: "transfer_proof" | "pos_receipt" | "shipping_receipt",
  ) {
    if (kind === "transfer_proof") {
      setNewTransferShot((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev.previewUrl);
          previewUrlsRef.current.delete(prev.previewUrl);
        }
        return null;
      });
    } else if (kind === "pos_receipt") {
      setNewReceiptShot((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev.previewUrl);
          previewUrlsRef.current.delete(prev.previewUrl);
        }
        return null;
      });
    } else {
      setNewShippingShot((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev.previewUrl);
          previewUrlsRef.current.delete(prev.previewUrl);
        }
        return null;
      });
    }
    setLastExtracted(null);
    setExtractSummary(null);
    setDupWarningHint(null);
  }

  function applyExtracted(
    draft: ExtractedTransferDraft,
    overwriteExisting: boolean,
  ) {
    const snap = formSnapshotRef.current;
    const { next, filledLabels, skippedLabels } =
      mergeExtractedTransferIntoForm({
        current: {
          bankAccountId: snap.bankAccountId,
          orderSource: snap.orderSource,
          transferDate: snap.transferDate,
          transferTime: snap.transferTime,
          transferAmount: snap.transferAmount,
          orderAmount: snap.orderAmount,
          shippingFee: snap.shippingFee,
          actualShippingFee: snap.actualShippingFee,
          courierName: snap.courierName,
          trackingNumber: snap.trackingNumber,
          senderName: snap.senderName,
          senderBank: snap.senderBank,
          referenceNumber: snap.referenceNumber,
          receiptNumber: snap.receiptNumber,
          receiptItems: snap.receiptItems,
          notes: snap.notes,
        },
        touched: {
          transferDate: snap.dateTouched,
          orderSource: snap.sourceTouched,
        },
        extracted: draft,
        overwriteExisting,
      });

    setBankAccountId(next.bankAccountId);
    setOrderSource(next.orderSource);
    setTransferDate(next.transferDate);
    setTransferTime(next.transferTime);
    setTransferAmount(next.transferAmount);
    setOrderAmount(next.orderAmount);
    setShippingFee(next.shippingFee);
    setActualShippingFee(next.actualShippingFee);
    setCourierName(next.courierName);
    setTrackingNumber(next.trackingNumber);
    if (
      draft.actual_shipping_fee !== null ||
      draft.courier_name ||
      draft.tracking_number
    ) {
      setPosHasShipping(true);
    }
    setSenderName(next.senderName);
    setSenderBank(next.senderBank);
    setReferenceNumber(next.referenceNumber);
    setReceiptNumber(next.receiptNumber);
    setReceiptItems(
      next.receiptItems.map((it, idx) => ({
        ...it,
        key: `ai-${Date.now()}-${idx}`,
      })),
    );
    setNotes(next.notes);

    setExtractSummary({
      filledLabels,
      skippedLabels,
      confidence: draft.confidence,
      warning: draft.warning,
      unmatchedBank:
        !draft.bank_account_id && draft.destination_account_detected
          ? draft.destination_account_detected
          : null,
    });

    if (filledLabels.length > 0) {
      toast(
        `${filledLabels.length} field diisi otomatis — cek kembali sebelum simpan`,
        "success",
      );
    } else if (skippedLabels.length > 0) {
      toast("Field yang sudah diisi dipertahankan", "info");
    } else {
      toast("Belum ada detail yang terbaca jelas dari foto", "info");
    }
  }

  async function handleExtract() {
    if (!canExtract || busy) return;

    extractAbortRef.current?.abort();
    const controller = new AbortController();
    extractAbortRef.current = controller;

    setExtracting(true);
    try {
      const fd = new FormData();
      if (newTransferShot) {
        fd.set("transfer_file", newTransferShot.file);
      } else if (existingTransferFile) {
        fd.set("existing_transfer_file_id", existingTransferFile.id);
      }
      if (newReceiptShot) {
        fd.set("receipt_file", newReceiptShot.file);
      } else if (existingReceiptFile) {
        fd.set("existing_receipt_file_id", existingReceiptFile.id);
      }
      if (newShippingShot) {
        fd.set("shipping_file", newShippingShot.file);
      } else if (existingShippingFile) {
        fd.set("existing_shipping_file_id", existingShippingFile.id);
      }
      if (editing?.id || savedProofId) {
        fd.set("exclude_proof_id", editing?.id ?? savedProofId ?? "");
      }

      const res = await fetch("/api/transfers/extract", {
        method: "POST",
        body: fd,
        signal: controller.signal,
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        extracted?: ExtractedTransferDraft;
        duplicateWarning?: {
          duplicatePhoto: boolean;
          duplicateRef: boolean;
          hint: string | null;
        };
      };

      if (!res.ok) {
        toast(body?.error ?? "Gagal membaca foto secara otomatis", "error");
        return;
      }
      if (!body?.extracted) {
        toast("Hasil baca foto kosong. Silakan isi manual.", "error");
        return;
      }

      setDupWarningHint(body.duplicateWarning?.hint ?? null);
      setLastExtracted(body.extracted);
      applyExtracted(body.extracted, false);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") return;
      toast("Gagal membaca foto. Periksa koneksi lalu coba lagi.", "error");
    } finally {
      if (extractAbortRef.current === controller) {
        extractAbortRef.current = null;
        setExtracting(false);
      }
    }
  }

  function addItemRow() {
    setReceiptItems((prev) => [
      ...prev,
      {
        key: `item-${crypto.randomUUID()}`,
        name: "",
        qty: 1,
        unit_price: 0,
        subtotal: 0,
      },
    ]);
  }

  function updateItemRow(
    key: string,
    patch: Partial<TransferReceiptItem>,
  ) {
    setReceiptItems((prev) =>
      prev.map((it) => (it.key === key ? updateReceiptItemRow(it, patch) : it)),
    );
  }

  function removeItemRow(key: string) {
    setReceiptItems((prev) => prev.filter((it) => it.key !== key));
  }

  const itemsSubtotalTotal = receiptItems.reduce(
    (sum, it) => sum + (it.subtotal || 0),
    0,
  );

  function sumItemsToOrderAmount() {
    if (itemsSubtotalTotal > 0) setOrderAmount(formatNum(itemsSubtotalTotal));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;

    if (!outletId) {
      toast("Outlet wajib dipilih", "error");
      return;
    }
    if (!editing && !hasTransferPhoto) {
      toast("Foto bukti transfer wajib diunggah", "error");
      return;
    }
    const tfAmount = parseNum(transferAmount);
    if (tfAmount <= 0) {
      toast("Nominal transfer wajib lebih dari 0", "error");
      return;
    }
    if (!transferDate) {
      toast("Tanggal transfer wajib diisi", "error");
      return;
    }

    const cleanItems: TransferReceiptItem[] = receiptItems
      .filter((it) => it.name.trim().length > 0)
      .map((it) => ({
        name: it.name.trim().slice(0, 160),
        qty: Math.max(1, Math.round(it.qty || 1)),
        unit_price: Math.max(0, Math.round(it.unit_price || 0)),
        subtotal: Math.max(0, Math.round(it.subtotal || 0)),
      }));

    setSaving(true);
    try {
      const payload: TransferProofInput = {
        outlet_id: outletId,
        bank_account_id: bankAccountId || null,
        order_source: orderSource,
        transfer_date: transferDate,
        transfer_time: transferTime.trim() || null,
        transfer_amount: tfAmount,
        order_amount: parseNum(orderAmount),
        shipping_fee: parseNum(shippingFee),
        actual_shipping_fee:
          actualShippingFee.trim() === ""
            ? null
            : parseNum(actualShippingFee),
        courier_name: courierName.trim() || null,
        tracking_number: trackingNumber.trim() || null,
        sender_name: senderName.trim() || null,
        sender_bank: senderBank.trim() || null,
        reference_number: referenceNumber.trim() || null,
        receipt_number: receiptNumber.trim() || null,
        receipt_items: cleanItems,
        notes: notes.trim() || null,
      };

      const targetIdFromSave = editing?.id ?? savedProofId;
      const saveRes = targetIdFromSave
        ? await updateTransferProof(targetIdFromSave, payload)
        : await createTransferProof(payload);

      if (saveRes?.error) {
        toast(saveRes.error, "error");
        return;
      }

      const targetId =
        targetIdFromSave ??
        ("id" in saveRes && typeof saveRes.id === "string"
          ? saveRes.id
          : null);

      if (!targetId) {
        toast("ID bukti transfer tidak ditemukan setelah menyimpan", "error");
        return;
      }
      setSavedProofId(targetId);

      let duplicatePhoto = false;
      if (newTransferShot || newReceiptShot || newShippingShot) {
        const fd = new FormData();
        fd.set("transfer_proof_id", targetId);
        if (newTransferShot) fd.set("transfer_file", newTransferShot.file);
        if (newReceiptShot) fd.set("receipt_file", newReceiptShot.file);
        if (newShippingShot) fd.set("shipping_file", newShippingShot.file);

        const uploadRes = await fetch("/api/transfers/files", {
          method: "POST",
          body: fd,
        });
        const uploadBody = (await uploadRes.json().catch(() => ({}))) as {
          error?: string;
          duplicatePhoto?: boolean;
        };
        if (!uploadRes.ok) {
          toast(
            uploadBody?.error ??
              "Data tersimpan, namun foto gagal diunggah. Klik Simpan untuk mencoba unggah ulang.",
            "error",
          );
          return;
        }
        duplicatePhoto = Boolean(uploadBody.duplicatePhoto);
      }

      const duplicateRef = Boolean(
        "duplicateRef" in saveRes && saveRes.duplicateRef,
      );
      if (duplicatePhoto || duplicateRef) {
        toast(
          "Tersimpan dengan peringatan duplikat — mohon diperiksa admin",
          "info",
        );
      } else {
        toast(
          editing ? "Bukti transfer diperbarui" : "Bukti transfer tersimpan",
          "success",
        );
      }
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  const transferPreviewSrc =
    newTransferShot?.previewUrl ??
    (existingTransferFile ? transferFileUrl(existingTransferFile.id) : null);
  const receiptPreviewSrc =
    newReceiptShot?.previewUrl ??
    (existingReceiptFile ? transferFileUrl(existingReceiptFile.id) : null);
  const shippingPreviewSrc =
    newShippingShot?.previewUrl ??
    (existingShippingFile ? transferFileUrl(existingShippingFile.id) : null);

  return (
    <>
      <Modal
        open={open}
        onClose={requestClose}
        title={editing ? "Edit Bukti Transfer" : "Catat Bukti Transfer"}
        size="lg"
      >
        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          {/* Dual Foto + Baca Otomatis DeepSeek */}
          <div
            className="space-y-3 border-b pb-4"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="label">Foto Bukti, Struk &amp; Resi</div>
                <p className="text-xs" style={{ color: "var(--muted)" }}>
                  Bukti transfer wajib, struk POS &amp; struk ekspedisi opsional. Tekan{" "}
                  <strong>Baca Otomatis</strong> agar DeepSeek mengisi form &amp; item struk.
                </p>
              </div>
              {canExtract && (
                <button
                  type="button"
                  onClick={handleExtract}
                  disabled={busy}
                  className="btn-outline h-9 shrink-0 border-brand/40 px-3 text-xs text-brand hover:bg-red-50 dark:border-red-500/40 dark:text-red-400 dark:hover:bg-red-950/30"
                >
                  {extracting ? (
                    <>
                      <Loader2
                        size={14}
                        className="motion-safe:animate-spin"
                        aria-hidden
                      />
                      Membaca...
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} aria-hidden />
                      {lastExtracted ? "Baca Ulang" : "Baca Otomatis"}
                    </>
                  )}
                </button>
              )}
            </div>

            <div
              className={cn(
                "grid grid-cols-1 gap-3",
                showShippingSection ? "sm:grid-cols-3" : "sm:grid-cols-2",
              )}
            >
              {/* Slot 1: Bukti Transfer (Wajib) */}
              <div className="space-y-1.5 rounded-xl bg-slate-50/90 p-2.5 dark:bg-slate-800/45">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[color:var(--fg)]">
                    1. Bukti Transfer{" "}
                    <span className="text-red-600 dark:text-red-400">*</span>
                  </span>
                  {transferPreviewSrc && (
                    <span
                      className="tabular-nums"
                      style={{ color: "var(--muted)" }}
                    >
                      {newTransferShot
                        ? formatFileSize(newTransferShot.file.size)
                        : existingTransferFile
                          ? formatFileSize(existingTransferFile.file_size)
                          : ""}
                    </span>
                  )}
                </div>
                <input
                  ref={transferInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handlePickPhoto(e, "transfer_proof")}
                />
                {transferPreviewSrc ? (
                  <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg bg-slate-200 dark:bg-slate-900">
                    <img
                      src={transferPreviewSrc}
                      alt="Pratinjau foto bukti transfer"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => transferInputRef.current?.click()}
                        className="rounded-lg bg-slate-950/75 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-950"
                      >
                        Ganti
                      </button>
                      {newTransferShot && (
                        <button
                          type="button"
                          aria-label="Hapus foto bukti transfer baru"
                          disabled={busy}
                          onClick={() => clearLocalShot("transfer_proof")}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-slate-950/75 text-white hover:bg-slate-950"
                        >
                          <X size={12} aria-hidden />
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => transferInputRef.current?.click()}
                    className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1.5 rounded-lg bg-slate-100 text-xs font-medium transition-colors hover:bg-slate-200/70 dark:bg-slate-900/70 dark:hover:bg-slate-900"
                    style={{ color: "var(--muted)" }}
                  >
                    {compressingKind === "transfer_proof" ? (
                      <>
                        <Loader2
                          size={20}
                          className="motion-safe:animate-spin"
                          aria-hidden
                        />
                        <span>Mengompres...</span>
                      </>
                    ) : (
                      <>
                        <Camera size={20} aria-hidden />
                        <span>Pilih Foto Bukti Transfer</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Slot 2: Struk POS (Opsional) */}
              <div className="space-y-1.5 rounded-xl bg-slate-50/90 p-2.5 dark:bg-slate-800/45">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[color:var(--fg)]">
                    2. Struk POS{" "}
                    <span className="font-normal" style={{ color: "var(--muted)" }}>
                      (opsional)
                    </span>
                  </span>
                  {receiptPreviewSrc && (
                    <span
                      className="tabular-nums"
                      style={{ color: "var(--muted)" }}
                    >
                      {newReceiptShot
                        ? formatFileSize(newReceiptShot.file.size)
                        : existingReceiptFile
                          ? formatFileSize(existingReceiptFile.file_size)
                          : ""}
                    </span>
                  )}
                </div>
                <input
                  ref={receiptInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handlePickPhoto(e, "pos_receipt")}
                />
                {receiptPreviewSrc ? (
                  <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg bg-slate-200 dark:bg-slate-900">
                    <img
                      src={receiptPreviewSrc}
                      alt="Pratinjau foto struk POS"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => receiptInputRef.current?.click()}
                        className="rounded-lg bg-slate-950/75 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-950"
                      >
                        Ganti
                      </button>
                      {newReceiptShot && (
                        <button
                          type="button"
                          aria-label="Hapus foto struk POS baru"
                          disabled={busy}
                          onClick={() => clearLocalShot("pos_receipt")}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-slate-950/75 text-white hover:bg-slate-950"
                        >
                          <X size={12} aria-hidden />
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => receiptInputRef.current?.click()}
                    className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1.5 rounded-lg bg-slate-100 text-xs font-medium transition-colors hover:bg-slate-200/70 dark:bg-slate-900/70 dark:hover:bg-slate-900"
                    style={{ color: "var(--muted)" }}
                  >
                    {compressingKind === "pos_receipt" ? (
                      <>
                        <Loader2
                          size={20}
                          className="motion-safe:animate-spin"
                          aria-hidden
                        />
                        <span>Mengompres...</span>
                      </>
                    ) : (
                      <>
                        <ReceiptText size={20} aria-hidden />
                        <span>Pilih Foto Struk POS</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Slot 3: Struk / Resi Ekspedisi (Opsional) */}
              {showShippingSection && (
                <div className="space-y-1.5 rounded-xl bg-slate-50/90 p-2.5 dark:bg-slate-800/45">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[color:var(--fg)]">
                      3. Struk Ekspedisi{" "}
                      <span
                        className="font-normal"
                        style={{ color: "var(--muted)" }}
                      >
                        (opsional)
                      </span>
                    </span>
                    {shippingPreviewSrc && (
                      <span
                        className="tabular-nums"
                        style={{ color: "var(--muted)" }}
                      >
                        {newShippingShot
                          ? formatFileSize(newShippingShot.file.size)
                          : existingShippingFile
                            ? formatFileSize(existingShippingFile.file_size)
                            : ""}
                      </span>
                    )}
                  </div>
                  <input
                    ref={shippingInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => handlePickPhoto(e, "shipping_receipt")}
                  />
                  {shippingPreviewSrc ? (
                    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg bg-slate-200 dark:bg-slate-900">
                      <img
                        src={shippingPreviewSrc}
                        alt="Pratinjau foto struk ekspedisi"
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => shippingInputRef.current?.click()}
                          className="rounded-lg bg-slate-950/75 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-950"
                        >
                          Ganti
                        </button>
                        {newShippingShot && (
                          <button
                            type="button"
                            aria-label="Hapus foto struk ekspedisi baru"
                            disabled={busy}
                            onClick={() => clearLocalShot("shipping_receipt")}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-slate-950/75 text-white hover:bg-slate-950"
                          >
                            <X size={12} aria-hidden />
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => shippingInputRef.current?.click()}
                      className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1.5 rounded-lg bg-slate-100 text-xs font-medium transition-colors hover:bg-slate-200/70 dark:bg-slate-900/70 dark:hover:bg-slate-900"
                      style={{ color: "var(--muted)" }}
                    >
                      {compressingKind === "shipping_receipt" ? (
                        <>
                          <Loader2
                            size={20}
                            className="motion-safe:animate-spin"
                            aria-hidden
                          />
                          <span>Mengompres...</span>
                        </>
                      ) : (
                        <>
                          <Truck size={20} aria-hidden />
                          <span>Pilih Foto Struk / Resi</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>

            {orderSource === "pos" && !showShippingSection && (
              <div className="flex">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPosHasShipping(true)}
                  className="btn-ghost h-8 px-2.5 text-xs text-[color:var(--muted)] hover:text-[color:var(--fg)]"
                >
                  <Truck size={14} aria-hidden />
                  Ada pengiriman ekspedisi?
                </button>
              </div>
            )}

            {dupWarningHint && (
              <div className="flex items-start gap-2 rounded-xl bg-red-50/90 px-3 py-2 text-xs text-red-900 dark:bg-red-950/35 dark:text-red-200">
                <AlertTriangle
                  size={15}
                  className="mt-0.5 shrink-0 text-red-600 dark:text-red-400"
                  aria-hidden
                />
                <span>
                  <strong>Peringatan Duplikat:</strong> {dupWarningHint}
                </span>
              </div>
            )}

            {extractSummary && (
              <div
                className={cn(
                  "space-y-1.5 rounded-xl px-3 py-2.5 text-xs",
                  extractSummary.confidence === "low" ||
                    Boolean(extractSummary.warning)
                    ? "bg-amber-50/90 text-amber-900 dark:bg-amber-950/35 dark:text-amber-200"
                    : "bg-emerald-50/90 text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 font-semibold">
                    <span
                      className={cn(
                        "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                        extractSummary.confidence === "low" ||
                          Boolean(extractSummary.warning)
                          ? "bg-amber-500"
                          : "bg-emerald-500",
                      )}
                      aria-hidden
                    />
                    <span>
                      Hasil baca otomatis — mohon cek kembali sebelum simpan.
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Tutup ringkasan baca otomatis"
                    onClick={() => setExtractSummary(null)}
                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
                  >
                    <X size={12} aria-hidden />
                  </button>
                </div>
                <div className="space-y-1 pl-3.5">
                  {extractSummary.filledLabels.length > 0 && (
                    <p>Terisi: {extractSummary.filledLabels.join(", ")}.</p>
                  )}
                  {extractSummary.unmatchedBank && (
                    <p>
                      Rekening tujuan &quot;{extractSummary.unmatchedBank}&quot;
                      belum cocok di master — pilih manual.
                    </p>
                  )}
                  {extractSummary.warning && <p>{extractSummary.warning}</p>}
                  {extractSummary.skippedLabels.length > 0 && lastExtracted && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>
                        Dipertahankan: {extractSummary.skippedLabels.join(", ")}.
                      </span>
                      <button
                        type="button"
                        onClick={() => applyExtracted(lastExtracted, true)}
                        className="font-semibold underline underline-offset-2 hover:opacity-80"
                      >
                        Timpa dengan hasil baca
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <fieldset
            disabled={extracting || saving}
            className="space-y-4 disabled:opacity-75"
          >
            {role === "kasir" ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs dark:bg-slate-800/45">
                <span
                  className="inline-flex items-center gap-1.5 font-medium"
                  style={{ color: "var(--muted)" }}
                >
                  <Store size={14} aria-hidden />
                  Outlet
                </span>
                <span className="font-semibold text-[color:var(--fg)]">
                  {outlets.find((o) => o.id === myOutletId)?.name ??
                    "(belum diassign)"}
                </span>
              </div>
            ) : null}

            <div
              className={cn(
                "grid grid-cols-1 gap-3",
                showShippingSection ? "sm:grid-cols-3" : "sm:grid-cols-2",
              )}
            >
              {role === "super_admin" && (
                <div className="min-w-0">
                  <label
                    htmlFor={`${formId}-outlet`}
                    className="label mb-1 block"
                  >
                    Outlet
                  </label>
                  <select
                    id={`${formId}-outlet`}
                    className="input"
                    value={outletId}
                    onChange={(e) => setOutletId(e.target.value)}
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
                <span className="label mb-1 block">Sumber Order</span>
                <div
                  className="grid grid-cols-2 gap-1 rounded-xl p-1"
                  style={{ backgroundColor: "var(--hover)" }}
                  role="radiogroup"
                  aria-label="Sumber order"
                >
                  {(
                    [
                      { key: "pos", label: "POS Kasir" },
                      { key: "whatsapp", label: "WhatsApp" },
                    ] as const
                  ).map((opt) => {
                    const active = orderSource === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => {
                          setSourceTouched(true);
                          setOrderSource(opt.key);
                        }}
                        className={cn(
                          "h-8 rounded-lg text-xs font-semibold transition",
                          active
                            ? "bg-brand text-white"
                            : "text-[color:var(--fg)] hover:bg-[var(--card)]/70",
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className={cn(
                  "min-w-0",
                  role === "super_admin" && "sm:col-span-2",
                )}
              >
                <label htmlFor={`${formId}-bank`} className="label mb-1 block">
                  Rekening Tujuan Penerimaan
                </label>
                <select
                  id={`${formId}-bank`}
                  className="input"
                  value={bankAccountId}
                  onChange={(e) => setBankAccountId(e.target.value)}
                >
                  <option value="">-- belum dipilih --</option>
                  {activeBanks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label} ({b.bank_name} · {b.account_number})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Detail Transfer */}
            <div
              className="space-y-3 border-t pt-3.5"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="label">Detail Transfer</div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="min-w-0 sm:col-span-1">
                  <label
                    htmlFor={`${formId}-tf-amount`}
                    className="label mb-1 block"
                  >
                    Nominal Transfer
                  </label>
                  <RupiahInput
                    id={`${formId}-tf-amount`}
                    value={transferAmount}
                    onChange={setTransferAmount}
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor={`${formId}-tf-date`}
                    className="label mb-1 block"
                  >
                    Tanggal Transfer
                  </label>
                  <input
                    id={`${formId}-tf-date`}
                    type="date"
                    className="input"
                    value={transferDate}
                    onChange={(e) => {
                      setDateTouched(true);
                      setTransferDate(e.target.value);
                    }}
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor={`${formId}-tf-time`}
                    className="label mb-1 block"
                  >
                    Jam (opsional)
                  </label>
                  <input
                    id={`${formId}-tf-time`}
                    type="time"
                    className="input"
                    value={transferTime}
                    onChange={(e) => setTransferTime(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="min-w-0">
                  <label
                    htmlFor={`${formId}-sender`}
                    className="label mb-1 block"
                  >
                    Nama Pengirim
                  </label>
                  <input
                    id={`${formId}-sender`}
                    type="text"
                    className="input"
                    maxLength={120}
                    placeholder="Opsional"
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor={`${formId}-sender-bank`}
                    className="label mb-1 block"
                  >
                    Bank / E-Wallet Asal
                  </label>
                  <input
                    id={`${formId}-sender-bank`}
                    type="text"
                    className="input"
                    maxLength={80}
                    placeholder="m-BCA, Livin, dll."
                    value={senderBank}
                    onChange={(e) => setSenderBank(e.target.value)}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={`${formId}-ref`} className="label mb-1 block">
                    No. Referensi Bank
                  </label>
                  <input
                    id={`${formId}-ref`}
                    type="text"
                    className="input tabular-nums"
                    maxLength={100}
                    placeholder="Untuk cek duplikat"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Detail Struk & Ongkir */}
            <div
              className="space-y-3 border-t pt-3.5"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="label">Struk POS &amp; Ongkos Kirim</div>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums",
                    match.state === "matched"
                      ? "text-emerald-700 dark:text-emerald-300"
                      : match.state === "underpaid"
                        ? "text-red-600 dark:text-red-400"
                        : match.state === "overpaid"
                          ? "text-amber-700 dark:text-amber-300"
                          : "",
                  )}
                  style={
                    match.state === "no_receipt_total"
                      ? { color: "var(--muted)" }
                      : undefined
                  }
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      match.state === "matched"
                        ? "bg-emerald-500"
                        : match.state === "underpaid"
                          ? "bg-red-500"
                          : match.state === "overpaid"
                            ? "bg-amber-500"
                            : "bg-slate-400 dark:bg-slate-500",
                    )}
                    aria-hidden
                  />
                  {match.state === "matched"
                    ? "Nominal Pas"
                    : match.state === "underpaid"
                      ? `Kurang ${formatIDR(Math.abs(match.difference))}`
                      : match.state === "overpaid"
                        ? `Lebih ${formatIDR(match.difference)}`
                        : "Total struk belum diisi"}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="min-w-0">
                  <label
                    htmlFor={`${formId}-receipt-no`}
                    className="label mb-1 block"
                  >
                    No. Struk POS
                  </label>
                  <input
                    id={`${formId}-receipt-no`}
                    type="text"
                    className="input tabular-nums"
                    maxLength={100}
                    placeholder="Opsional"
                    value={receiptNumber}
                    onChange={(e) => setReceiptNumber(e.target.value)}
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor={`${formId}-order-amount`}
                    className="label mb-1 block"
                  >
                    Total Belanja Struk
                  </label>
                  <RupiahInput
                    id={`${formId}-order-amount`}
                    value={orderAmount}
                    onChange={setOrderAmount}
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor={`${formId}-shipping`}
                    className="label mb-1 block"
                  >
                    Ongkir Customer
                  </label>
                  <RupiahInput
                    id={`${formId}-shipping`}
                    value={shippingFee}
                    onChange={setShippingFee}
                  />
                  {canFillShippingFromDiff && (
                    <button
                      type="button"
                      onClick={() =>
                        setShippingFee(formatNum(match.difference))
                      }
                      className="mt-1 text-[11px] font-semibold text-brand hover:underline dark:text-red-400"
                    >
                      Isi ongkir dari selisih ({formatIDR(match.difference)})
                    </button>
                  )}
                </div>
              </div>

              {/* Daftar Item Struk */}
              <div className="space-y-2 rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span
                      className="text-xs font-semibold"
                      style={{ color: "var(--muted)" }}
                    >
                      Daftar Item Struk ({receiptItems.length})
                    </span>
                    {receiptItems.length > 0 && (
                      <span
                        className="ml-2 text-xs font-semibold tabular-nums text-[color:var(--fg)]"
                      >
                        Total: {formatIDR(itemsSubtotalTotal)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {receiptItems.length > 0 && (
                      <button
                        type="button"
                        onClick={sumItemsToOrderAmount}
                        className="btn-ghost h-8 px-2 text-xs"
                      >
                        Pakai Total Item
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={addItemRow}
                      className="btn-outline h-8 px-2.5 text-xs"
                    >
                      <Plus size={13} aria-hidden />
                      Item
                    </button>
                  </div>
                </div>

                {receiptItems.length === 0 ? (
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    Item terisi otomatis jika foto struk POS diunggah dan dibaca otomatis.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    <div
                      className="hidden text-[11px] font-medium sm:grid sm:grid-cols-[minmax(0,1fr)_3.75rem_6.5rem_6.5rem_2.25rem] sm:gap-2"
                      style={{ color: "var(--muted)" }}
                      aria-hidden="true"
                    >
                      <span>Item</span>
                      <span className="text-center">Qty</span>
                      <span className="text-right">Harga</span>
                      <span className="text-right">Subtotal</span>
                      <span />
                    </div>
                    {receiptItems.map((it, idx) => {
                      const itemDiscount = getReceiptItemDiscount(it);
                      return (
                        <div key={it.key} className="space-y-1">
                          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_3.75rem_6.5rem_6.5rem_2.25rem] sm:items-center">
                            <div className="min-w-0">
                              <label
                                htmlFor={`${formId}-item-name-${it.key}`}
                                className="sr-only"
                              >
                                Nama item {idx + 1}
                              </label>
                              <input
                                id={`${formId}-item-name-${it.key}`}
                                type="text"
                                className="input h-9 text-xs"
                                maxLength={160}
                                placeholder="Nama produk / menu"
                                value={it.name}
                                onChange={(e) =>
                                  updateItemRow(it.key, { name: e.target.value })
                                }
                              />
                            </div>
                            <button
                              type="button"
                              aria-label={`Hapus item ${idx + 1}`}
                              onClick={() => removeItemRow(it.key)}
                              className="btn-ghost h-9 w-9 p-0 text-red-600 dark:text-red-400 sm:order-5"
                            >
                              <Trash2 size={14} aria-hidden />
                            </button>
                            <div className="col-span-2 grid grid-cols-3 gap-2 sm:contents">
                              <div className="min-w-0">
                                <label
                                  htmlFor={`${formId}-item-qty-${it.key}`}
                                  className="mb-0.5 block text-[11px] font-medium sm:sr-only"
                                  style={{ color: "var(--muted)" }}
                                >
                                  Qty
                                </label>
                                <input
                                  id={`${formId}-item-qty-${it.key}`}
                                  type="number"
                                  min={1}
                                  className="input h-9 text-center text-xs tabular-nums"
                                  value={it.qty}
                                  onChange={(e) =>
                                    updateItemRow(it.key, {
                                      qty: Math.max(1, Number(e.target.value) || 1),
                                    })
                                  }
                                />
                              </div>
                              <div className="min-w-0">
                                <label
                                  htmlFor={`${formId}-item-price-${it.key}`}
                                  className="mb-0.5 block text-[11px] font-medium sm:sr-only"
                                  style={{ color: "var(--muted)" }}
                                >
                                  Harga
                                </label>
                                <input
                                  id={`${formId}-item-price-${it.key}`}
                                  type="text"
                                  inputMode="numeric"
                                  className="input h-9 text-right text-xs tabular-nums"
                                  placeholder="Harga"
                                  value={formatNum(it.unit_price)}
                                  onChange={(e) =>
                                    updateItemRow(it.key, {
                                      unit_price: parseNum(e.target.value),
                                    })
                                  }
                                />
                              </div>
                              <div className="min-w-0">
                                <label
                                  htmlFor={`${formId}-item-subtotal-${it.key}`}
                                  className="mb-0.5 block text-[11px] font-medium sm:sr-only"
                                  style={{ color: "var(--muted)" }}
                                >
                                  Subtotal
                                </label>
                                <input
                                  id={`${formId}-item-subtotal-${it.key}`}
                                  type="text"
                                  inputMode="numeric"
                                  className="input h-9 text-right text-xs font-semibold tabular-nums"
                                  placeholder="Subtotal"
                                  value={formatNum(it.subtotal)}
                                  onChange={(e) =>
                                    updateItemRow(it.key, {
                                      subtotal: parseNum(e.target.value),
                                    })
                                  }
                                />
                              </div>
                            </div>
                          </div>
                          {itemDiscount > 0 && (
                            <div className="text-[11px] font-medium tabular-nums text-emerald-700 dark:text-emerald-300">
                              Diskon -{formatIDR(itemDiscount)} (normal{" "}
                              {formatIDR(it.qty * it.unit_price)})
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Ekspedisi & Ongkir Aktual */}
            {showShippingSection && (
              <div
                className="space-y-3 border-t pt-3.5"
                style={{ borderColor: "var(--border)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="label">Ekspedisi &amp; Ongkir Aktual</div>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums",
                      shippingDiff.state === "shortfall"
                        ? "text-red-600 dark:text-red-400"
                        : shippingDiff.state === "matched" ||
                            shippingDiff.state === "surplus"
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "",
                    )}
                    style={
                      shippingDiff.state === "no_actual_shipping"
                        ? { color: "var(--muted)" }
                        : undefined
                    }
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        shippingDiff.state === "shortfall"
                          ? "bg-red-500"
                          : shippingDiff.state === "matched" ||
                              shippingDiff.state === "surplus"
                            ? "bg-emerald-500"
                            : "bg-slate-400 dark:bg-slate-500",
                      )}
                      aria-hidden
                    />
                    {shippingDiff.state === "matched"
                      ? "Ongkir Pas"
                      : shippingDiff.state === "surplus"
                        ? `Lebih Ongkir +${formatIDR(shippingDiff.difference)}`
                        : shippingDiff.state === "shortfall"
                          ? `Kurang Ongkir -${formatIDR(Math.abs(shippingDiff.difference))}`
                          : "Ongkir aktual belum diisi"}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="min-w-0">
                    <label
                      htmlFor={`${formId}-courier`}
                      className="label mb-1 block"
                    >
                      Ekspedisi
                    </label>
                    <input
                      id={`${formId}-courier`}
                      type="text"
                      className="input"
                      maxLength={80}
                      placeholder="JNE, Paxel, GoSend..."
                      value={courierName}
                      onChange={(e) => setCourierName(e.target.value)}
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor={`${formId}-tracking`}
                      className="label mb-1 block"
                    >
                      No. Resi
                    </label>
                    <input
                      id={`${formId}-tracking`}
                      type="text"
                      className="input tabular-nums"
                      maxLength={100}
                      placeholder="Opsional"
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor={`${formId}-actual-shipping`}
                      className="label mb-1 block"
                    >
                      Ongkir Aktual
                    </label>
                    <RupiahInput
                      id={`${formId}-actual-shipping`}
                      value={actualShippingFee}
                      onChange={setActualShippingFee}
                      placeholder="Belum diisi"
                    />
                  </div>
                </div>
              </div>
            )}

            <div>
              <label htmlFor={`${formId}-notes`} className="label mb-1 block">
                Catatan (opsional)
              </label>
              <textarea
                id={`${formId}-notes`}
                className="input min-h-16"
                maxLength={1000}
                placeholder="Nama pemesan WA, alamat kirim, atau catatan lain..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </fieldset>

          <div
            className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              className="btn-outline"
              onClick={requestClose}
              disabled={busy}
            >
              Batal
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {saving ? (
                <>
                  <Loader2
                    size={15}
                    className="motion-safe:animate-spin"
                    aria-hidden
                  />
                  Menyimpan...
                </>
              ) : (
                "Simpan"
              )}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmDiscard}
        title="Buang perubahan?"
        message="Isian bukti transfer ini belum disimpan."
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
