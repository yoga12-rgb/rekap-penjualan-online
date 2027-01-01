"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  Camera,
  CheckCircle2,
  Minus,
  Pencil,
  Plus,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay } from "@/lib/date";
import { compressEvidenceImage } from "@/lib/imageCompress";
import type { CachedInvProductRow } from "@/lib/mastersCache";
import { cn, formatIDR } from "@/lib/utils";
import type { InvActiveBatchRow } from "../../inventoryData";
import {
  cancelTransferAction,
  confirmTransferAction,
  rejectTransferAction,
  shipTransferAction,
  updateTransferItemsAction,
  updateTransferShippingAction,
} from "../actions";
import {
  DELIVERY_METHOD_LABELS,
  DELIVERY_SESSION_LABELS,
  getTransferStatusClass,
  isBatchExpired,
  TRANSFER_MODE_LABEL,
  TRANSFER_STATUS_LABEL,
  validatePartialReceiveItems,
  type InvDeliveryMethod,
  type InvTransferMode,
  type InvTransferStatus,
  type PartialReceiveDraft,
} from "../transferUtils";

export type TransferDetailItem = {
  id: string;
  sourceBatchId: string;
  productId: string;
  sku: string;
  productName: string;
  unit: string;
  isPerishable: boolean;
  quantity: number;
  receivedQty: number | null;
  lossReason: string | null;
  hasDestinationBatch: boolean;
  sourceProducedAt: string | null;
  sourceExpiresAt: string | null;
};

export type TransferLossPhotoItem = {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  caption: string | null;
  uploadedBy: string | null;
  createdAt: string;
};

export type TransferDetailData = {
  id: string;
  code: string;
  fromLocationId: string;
  toLocationId: string;
  fromLabel: string;
  toLabel: string;
  mode: InvTransferMode;
  status: InvTransferStatus;
  notes: string | null;
  courierName: string | null;
  deliverySession: "morning" | "afternoon" | null;
  deliveryMethod: InvDeliveryMethod | null;
  shippingCost: number;
  lossPhotos: TransferLossPhotoItem[];
  createdByName: string | null;
  confirmedByName: string | null;
  createdAt: string;
  shippedAt: string | null;
  receivedAt: string | null;
  items: TransferDetailItem[];
};

function MetaBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50/90 px-3 py-2 dark:bg-slate-800/45">
      <div
        className="text-[11px] font-semibold uppercase tracking-wide"
        style={{ color: "var(--muted)" }}
      >
        {label}
      </div>
      <div className="mt-0.5 text-sm font-medium tabular-nums">{value}</div>
    </div>
  );
}

export function TransferDetailClient({
  detail,
  currentUserId,
  initialNowMs,
  isAdmin,
  canSend,
  canReceive,
  editableBatches,
  products,
}: {
  detail: TransferDetailData;
  currentUserId: string;
  initialNowMs: number;
  isAdmin: boolean;
  canSend: boolean;
  canReceive: boolean;
  editableBatches: InvActiveBatchRow[];
  products: CachedInvProductRow[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const [shipModalOpen, setShipModalOpen] = useState(false);
  const [editShippingOpen, setEditShippingOpen] = useState(false);
  const [courierName, setCourierName] = useState(detail.courierName ?? "");
  const [deliverySession, setDeliverySession] = useState<
    "" | "morning" | "afternoon"
  >(detail.deliverySession ?? "");
  const [deliveryMethod, setDeliveryMethod] = useState<InvDeliveryMethod>(
    detail.deliveryMethod ?? "internal_ops",
  );
  const [shippingCost, setShippingCost] = useState(
    detail.shippingCost > 0 ? String(Math.round(detail.shippingCost)) : "",
  );
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [receiveDrafts, setReceiveDrafts] = useState<
    Record<string, PartialReceiveDraft>
  >({});
  const [lossPhotoFile, setLossPhotoFile] = useState<File | null>(null);
  const [lossPhotoCaption, setLossPhotoCaption] = useState("");
  const [previewPhoto, setPreviewPhoto] =
    useState<TransferLossPhotoItem | null>(null);
  const [deletePhotoTarget, setDeletePhotoTarget] =
    useState<TransferLossPhotoItem | null>(null);
  const [deletePhotoBusy, setDeletePhotoBusy] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editDrafts, setEditDrafts] = useState<Record<string, string>>({});

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  // Maks qty per batch saat edit = sisa batch saat ini + qty yang sudah ditahan oleh transfer ini
  const editCandidates = useMemo(() => {
    const heldByBatch = new Map<string, number>();
    for (const it of detail.items) {
      heldByBatch.set(it.sourceBatchId, it.quantity);
    }
    return editableBatches
      .map((b) => ({
        ...b,
        maxEditableQty: b.remaining_qty + (heldByBatch.get(b.id) ?? 0),
        expired: isBatchExpired(b.expires_at, initialNowMs),
      }))
      .filter(
        (b) => b.maxEditableQty > 0 && (!b.expired || heldByBatch.has(b.id)),
      );
  }, [editableBatches, detail.items, initialNowMs]);

  const showEdit = detail.status === "pending" && (canSend || isAdmin);
  const showShip =
    detail.mode === "two_way" &&
    detail.status === "pending" &&
    (canSend || isAdmin);
  const showEditShipping =
    detail.status === "in_transit"
      ? isAdmin || canSend || canReceive
      : detail.status === "received"
        ? isAdmin || canSend
        : false;
  const showCancel =
    (detail.status === "pending" || detail.status === "in_transit") &&
    (canSend || isAdmin);
  const showConfirm =
    detail.mode === "two_way" &&
    (detail.status === "pending" || detail.status === "in_transit") &&
    (canReceive || isAdmin);
  const showReject =
    detail.mode === "two_way" &&
    (detail.status === "pending" || detail.status === "in_transit") &&
    (canReceive || isAdmin);

  const isReceived = detail.status === "received";
  const totalQty = detail.items.reduce((s, it) => s + it.quantity, 0);
  const totalReceived = detail.items.reduce(
    (s, it) => s + (it.receivedQty ?? 0),
    0,
  );
  const totalLoss = detail.items.reduce(
    (s, it) =>
      s + (it.receivedQty !== null ? Math.max(0, it.quantity - it.receivedQty) : 0),
    0,
  );
  const totalDraftLoss = useMemo(
    () =>
      detail.items.reduce((sum, it) => {
        const draft = receiveDrafts[it.id];
        if (!draft) return sum;
        const parsedQty = Number(draft.receivedQty);
        if (
          Number.isFinite(parsedQty) &&
          parsedQty >= 0 &&
          parsedQty <= it.quantity
        ) {
          return sum + (it.quantity - parsedQty);
        }
        return sum;
      }, 0),
    [detail.items, receiveDrafts],
  );

  const statusStyle = getTransferStatusClass(detail.status);

  function openConfirmModal() {
    const init: Record<string, PartialReceiveDraft> = {};
    for (const it of detail.items) {
      init[it.id] = { receivedQty: String(it.quantity), lossReason: "" };
    }
    setReceiveDrafts(init);
    setLossPhotoFile(null);
    setLossPhotoCaption("");
    setConfirmOpen(true);
  }

  function openShipModal() {
    setCourierName(detail.courierName ?? "");
    setDeliverySession(detail.deliverySession ?? "");
    setDeliveryMethod(detail.deliveryMethod ?? "internal_ops");
    setShippingCost(
      detail.shippingCost > 0 ? String(Math.round(detail.shippingCost)) : "",
    );
    setShipModalOpen(true);
  }

  function openEditShippingModal() {
    setCourierName(detail.courierName ?? "");
    setDeliverySession(detail.deliverySession ?? "");
    setDeliveryMethod(detail.deliveryMethod ?? "internal_ops");
    setShippingCost(
      detail.shippingCost > 0 ? String(Math.round(detail.shippingCost)) : "",
    );
    setEditShippingOpen(true);
  }

  function openEditModal() {
    const init: Record<string, string> = {};
    for (const it of detail.items) {
      init[it.sourceBatchId] = String(it.quantity);
    }
    setEditDrafts(init);
    setEditOpen(true);
  }

  async function handleShip() {
    if (busy) return;
    setBusy(true);
    const res = await shipTransferAction(
      detail.id,
      courierName.trim() || null,
      deliverySession || null,
      deliveryMethod,
      Math.max(0, Math.round(Number(shippingCost) || 0)),
    );
    setBusy(false);
    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Transfer ditandai sedang dikirim.", "success");
    setShipModalOpen(false);
    router.refresh();
  }

  async function handleSaveShipping() {
    if (busy) return;
    setBusy(true);
    const res = await updateTransferShippingAction({
      transfer_id: detail.id,
      delivery_method: deliveryMethod,
      courier_name: courierName.trim() || null,
      delivery_session: deliverySession || null,
      shipping_cost: Math.max(0, Math.round(Number(shippingCost) || 0)),
    });
    setBusy(false);
    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Info kurir & ongkir berhasil diperbarui.", "success");
    setEditShippingOpen(false);
    router.refresh();
  }

  async function handleCancel() {
    if (busy) return;
    setBusy(true);
    const res = await cancelTransferAction(detail.id);
    setBusy(false);
    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Transfer dibatalkan & stok dikembalikan.", "success");
    setCancelConfirmOpen(false);
    router.refresh();
  }

  async function handleReject() {
    if (busy) return;
    setBusy(true);
    const res = await rejectTransferAction(detail.id, rejectReason || null);
    setBusy(false);
    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Transfer ditolak & stok dikembalikan.", "success");
    setRejectOpen(false);
    setRejectReason("");
    router.refresh();
  }

  async function handleConfirmReceive() {
    if (busy) return;
    const validation = validatePartialReceiveItems(
      detail.items.map((it) => ({
        id: it.id,
        quantity: it.quantity,
        productName: it.productName,
      })),
      receiveDrafts,
    );
    if (validation.error) {
      toast(validation.error, "error");
      return;
    }

    setBusy(true);
    const res = await confirmTransferAction(detail.id, validation.payload);
    if ("error" in res && res.error) {
      setBusy(false);
      toast(res.error, "error");
      return;
    }

    let photoWarning: string | null = null;
    if (validation.totalLoss > 0 && lossPhotoFile) {
      try {
        const compressed = await compressEvidenceImage(lossPhotoFile);
        const fd = new FormData();
        fd.append("transfer_id", detail.id);
        if (lossPhotoCaption.trim()) {
          fd.append("caption", lossPhotoCaption.trim());
        }
        fd.append("file", compressed);
        const uploadRes = await fetch("/api/inventory/transfer-loss-photos", {
          method: "POST",
          body: fd,
        });
        if (!uploadRes.ok) {
          const payload = (await uploadRes.json().catch(() => ({}))) as {
            error?: string;
          };
          photoWarning = payload.error ?? "Gagal mengunggah foto bukti susut.";
        }
      } catch (err) {
        photoWarning =
          err instanceof Error
            ? err.message
            : "Gagal memproses foto bukti susut.";
      }
    }

    setBusy(false);
    const syncedCount =
      "onlineSyncSummary" in res && res.onlineSyncSummary
        ? res.onlineSyncSummary.synced_count
        : 0;
    const baseMsg =
      validation.totalLoss > 0
        ? `Transfer diterima (${validation.totalReceived} unit, susut ${validation.totalLoss} unit).`
        : "Transfer berhasil diterima utuh.";
    const fullMsg =
      syncedCount > 0
        ? `${baseMsg} ${syncedCount} order online tertunda otomatis disinkronkan.`
        : baseMsg;
    toast(fullMsg, "success");
    if (photoWarning) {
      toast(`Penerimaan tersimpan, namun foto gagal: ${photoWarning}`, "error");
    }
    setLossPhotoFile(null);
    setLossPhotoCaption("");
    setConfirmOpen(false);
    router.refresh();
  }

  async function handleDeleteLossPhoto() {
    if (!deletePhotoTarget || deletePhotoBusy) return;
    setDeletePhotoBusy(true);
    try {
      const res = await fetch(
        `/api/inventory/transfer-loss-photos/${deletePhotoTarget.id}`,
        { method: "DELETE" },
      );
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        toast(payload.error ?? "Gagal menghapus foto bukti susut.", "error");
        return;
      }
      toast("Foto bukti susut berhasil dihapus.", "success");
      if (previewPhoto?.id === deletePhotoTarget.id) {
        setPreviewPhoto(null);
      }
      setDeletePhotoTarget(null);
      router.refresh();
    } catch {
      toast("Gagal terhubung ke server saat menghapus foto.", "error");
    } finally {
      setDeletePhotoBusy(false);
    }
  }

  async function handleSaveEdit() {
    if (busy) return;
    const itemsPayload: Array<{ source_batch_id: string; quantity: number }> = [];
    for (const batch of editCandidates) {
      const raw = (editDrafts[batch.id] ?? "").trim();
      if (!raw || raw === "0") continue;
      if (batch.expired) {
        const sku = productMap.get(batch.product_id)?.sku ?? "Batch";
        toast(
          `${sku} sudah kedaluwarsa — kosongkan qty menjadi 0 sebelum menyimpan.`,
          "error",
        );
        return;
      }
      const num = Number(raw);
      if (!Number.isInteger(num) || num < 1 || num > batch.maxEditableQty) {
        toast(`Qty batch tidak valid (maks ${batch.maxEditableQty}).`, "error");
        return;
      }
      itemsPayload.push({ source_batch_id: batch.id, quantity: num });
    }
    if (itemsPayload.length === 0) {
      toast("Minimal satu item transfer wajib diisi.", "error");
      return;
    }

    setBusy(true);
    const res = await updateTransferItemsAction(detail.id, itemsPayload);
    setBusy(false);
    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Item transfer berhasil diperbarui.", "success");
    setEditOpen(false);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <Link
        href="/inventory/transfers"
        className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
        style={{ color: "var(--muted)" }}
      >
        <ArrowLeft size={14} aria-hidden="true" />
        Kembali ke daftar transfer
      </Link>

      <div className="card p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-lg sm:text-xl font-bold tracking-tight">
                {detail.code}
              </h1>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                  statusStyle.pillClass,
                )}
              >
                <span
                  className={cn("h-1.5 w-1.5 rounded-full", statusStyle.dotClass)}
                  aria-hidden="true"
                />
                {TRANSFER_STATUS_LABEL[detail.status]}
              </span>
              {isReceived && totalLoss > 0 && (
                <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                  Susut {totalLoss}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
              {detail.fromLabel} → {detail.toLabel} ·{" "}
              {TRANSFER_MODE_LABEL[detail.mode]}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {showEdit && (
              <button
                type="button"
                className="btn-outline h-9 text-xs"
                onClick={openEditModal}
              >
                <Pencil size={14} aria-hidden="true" />
                Edit Item
              </button>
            )}
            {showEditShipping && (
              <button
                type="button"
                className="btn-outline h-9 text-xs"
                onClick={openEditShippingModal}
              >
                <Pencil size={14} aria-hidden="true" />
                Edit Kurir / Ongkir
              </button>
            )}
            {showShip && (
              <button
                type="button"
                className="btn-outline h-9 text-xs"
                onClick={openShipModal}
              >
                <Send size={14} aria-hidden="true" />
                Tandai Dikirim
              </button>
            )}
            {showConfirm && (
              <button
                type="button"
                className="btn-primary h-9 text-xs"
                onClick={openConfirmModal}
              >
                <CheckCircle2 size={14} aria-hidden="true" />
                Konfirmasi Diterima
              </button>
            )}
            {showReject && (
              <button
                type="button"
                className="btn-outline h-9 text-xs text-red-600 dark:text-red-400"
                onClick={() => {
                  setRejectReason("");
                  setRejectOpen(true);
                }}
              >
                <XCircle size={14} aria-hidden="true" />
                Tolak
              </button>
            )}
            {showCancel && (
              <button
                type="button"
                className="btn-outline h-9 text-xs text-red-600 dark:text-red-400"
                onClick={() => setCancelConfirmOpen(true)}
              >
                <Ban size={14} aria-hidden="true" />
                Batalkan
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <MetaBlock label="Dibuat (WIB)" value={isoToWIBDisplay(detail.createdAt)} />
          <MetaBlock
            label="Dikirim (WIB)"
            value={detail.shippedAt ? isoToWIBDisplay(detail.shippedAt) : "-"}
          />
          <MetaBlock
            label="Diterima (WIB)"
            value={detail.receivedAt ? isoToWIBDisplay(detail.receivedAt) : "-"}
          />
          <MetaBlock
            label={isReceived ? "Total Diterima" : "Total Dikirim"}
            value={
              isReceived
                ? `${totalReceived.toLocaleString("id-ID")} / ${totalQty.toLocaleString("id-ID")} unit`
                : `${totalQty.toLocaleString("id-ID")} unit`
            }
          />
          <MetaBlock label="Pembuat" value={detail.createdByName ?? "-"} />
          <MetaBlock label="Diproses Oleh" value={detail.confirmedByName ?? "-"} />
          <MetaBlock label="Kurir" value={detail.courierName ?? "-"} />
          <MetaBlock
            label="Sesi Kirim"
            value={
              detail.deliverySession
                ? DELIVERY_SESSION_LABELS[detail.deliverySession]
                : "-"
            }
          />
          <MetaBlock
            label="Metode Kirim"
            value={
              detail.deliveryMethod
                ? DELIVERY_METHOD_LABELS[detail.deliveryMethod]
                : "-"
            }
          />
          <MetaBlock
            label="Ongkir"
            value={
              detail.shippingCost > 0 ? formatIDR(detail.shippingCost) : "Rp 0"
            }
          />
        </div>

        {detail.notes && (
          <div className="rounded-xl bg-slate-50/90 px-3 py-2 text-xs whitespace-pre-line dark:bg-slate-800/45">
            <span className="font-semibold" style={{ color: "var(--muted)" }}>
              Catatan:{" "}
            </span>
            {detail.notes}
          </div>
        )}
      </div>

      <div className="space-y-2.5 sm:hidden">
        {detail.items.map((it) => {
          const loss =
            it.receivedQty !== null ? Math.max(0, it.quantity - it.receivedQty) : 0;
          return (
            <div key={it.id} className="card p-3.5 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-sm">{it.productName}</div>
                  <div style={{ color: "var(--muted)" }}>{it.sku}</div>
                </div>
                <strong className="tabular-nums shrink-0">
                  {it.quantity} {it.unit}
                </strong>
              </div>
              <div className="rounded-xl bg-slate-50/90 px-3 py-2 space-y-0.5 tabular-nums dark:bg-slate-800/45">
                {it.sourceProducedAt && (
                  <div style={{ color: "var(--muted)" }}>
                    Prod: {isoToWIBDisplay(it.sourceProducedAt)}
                    {it.isPerishable && it.sourceExpiresAt
                      ? ` · Exp: ${isoToWIBDisplay(it.sourceExpiresAt)}`
                      : ""}
                  </div>
                )}
                {isReceived && (
                  <div>
                    Diterima: <strong>{it.receivedQty ?? 0}</strong> · Susut:{" "}
                    <strong
                      className={
                        loss > 0 ? "text-amber-700 dark:text-amber-300" : ""
                      }
                    >
                      {loss}
                    </strong>
                    {it.lossReason ? ` (${it.lossReason})` : ""}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="hidden sm:block card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Produk</th>
              <th>Batch Sumber</th>
              <th className="text-right">Dikirim</th>
              {isReceived && (
                <>
                  <th className="text-right">Diterima</th>
                  <th className="text-right">Susut</th>
                  <th>Alasan Susut</th>
                </>
              )}
              <th>Batch Tujuan</th>
            </tr>
          </thead>
          <tbody>
            {detail.items.map((it) => {
              const loss =
                it.receivedQty !== null
                  ? Math.max(0, it.quantity - it.receivedQty)
                  : 0;
              return (
                <tr key={it.id} className="tabular-nums">
                  <td>
                    <div className="font-medium">{it.productName}</div>
                    <div
                      className="text-xs"
                      style={{ color: "var(--muted)" }}
                    >
                      {it.sku}
                    </div>
                  </td>
                  <td className="text-xs" style={{ color: "var(--muted)" }}>
                    {it.sourceProducedAt ? (
                      <div>
                        <div>Prod {isoToWIBDisplay(it.sourceProducedAt)}</div>
                        {it.isPerishable && it.sourceExpiresAt && (
                          <div>Exp {isoToWIBDisplay(it.sourceExpiresAt)}</div>
                        )}
                      </div>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="text-right font-semibold">
                    {it.quantity} {it.unit}
                  </td>
                  {isReceived && (
                    <>
                      <td className="text-right">{it.receivedQty ?? "-"}</td>
                      <td
                        className={cn(
                          "text-right font-semibold",
                          loss > 0 && "text-amber-700 dark:text-amber-300",
                        )}
                      >
                        {loss}
                      </td>
                      <td className="text-xs" style={{ color: "var(--muted)" }}>
                        {it.lossReason ?? "-"}
                      </td>
                    </>
                  )}
                  <td className="text-xs">
                    {it.hasDestinationBatch ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                        Terbuat
                      </span>
                    ) : (
                      <span style={{ color: "var(--muted)" }}>-</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {detail.lossPhotos.length > 0 && (
        <section className="card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Camera
              size={16}
              className="text-amber-700 dark:text-amber-300"
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold">
              Bukti Foto Susut / Kerusakan ({detail.lossPhotos.length})
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {detail.lossPhotos.map((photo) => {
              const canDelete = isAdmin || photo.uploadedBy === currentUserId;
              return (
                <div
                  key={photo.id}
                  className="group flex flex-col overflow-hidden rounded-xl bg-slate-50/90 dark:bg-slate-800/45"
                >
                  <button
                    type="button"
                    className="w-full text-left transition hover:bg-[var(--hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
                    onClick={() => setPreviewPhoto(photo)}
                  >
                    <div className="aspect-video w-full overflow-hidden bg-slate-200/70 dark:bg-slate-900">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/inventory/transfer-loss-photos/${photo.id}`}
                        alt={photo.caption ?? photo.fileName}
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                    </div>
                    <div className="p-2 text-xs">
                      <div className="truncate font-medium">
                        {photo.caption || photo.fileName}
                      </div>
                      <div
                        className="text-[11px] tabular-nums"
                        style={{ color: "var(--muted)" }}
                      >
                        {isoToWIBDisplay(photo.createdAt)}
                      </div>
                    </div>
                  </button>
                  {canDelete && (
                    <div
                      className="mt-auto border-t px-2 py-1.5"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <button
                        type="button"
                        className="inline-flex w-full items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-red-600 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 dark:text-red-400 dark:hover:bg-red-950/40"
                        onClick={() => setDeletePhotoTarget(photo)}
                      >
                        <Trash2 size={12} aria-hidden="true" />
                        Hapus
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <Modal
        open={shipModalOpen}
        onClose={() => !busy && setShipModalOpen(false)}
        title="Tandai Transfer Dikirim"
        size="md"
      >
        <div className="space-y-3.5">
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Ubah status transfer <strong>{detail.code}</strong> menjadi{" "}
            <strong>Dalam Perjalanan</strong>. Nama kurir dan sesi kirim
            bersifat opsional.
          </p>
          <div>
            <span className="label">Metode Pengiriman</span>
            <div
              role="tablist"
              aria-label="Metode pengiriman"
              className="mt-1 grid grid-cols-2 gap-1 rounded-xl p-1"
              style={{ backgroundColor: "var(--hover)" }}
            >
              {(["internal_ops", "third_party"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={deliveryMethod === m}
                  onClick={() => {
                    setDeliveryMethod(m);
                  }}
                  className={cn(
                    "rounded-lg py-1.5 text-xs font-semibold transition",
                    deliveryMethod === m
                      ? "bg-brand text-white"
                      : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
                  )}
                >
                  {DELIVERY_METHOD_LABELS[m]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="ship-courier" className="label">
              {deliveryMethod === "third_party"
                ? "Jasa Kirim / Driver (opsional)"
                : "Nama Tim Operasional (opsional)"}
            </label>
            <input
              id="ship-courier"
              type="text"
              maxLength={100}
              className="input mt-1 h-9"
              placeholder={
                deliveryMethod === "third_party"
                  ? "Mis. Lalamove / GoSend"
                  : "Mis. Tim Ops - Pak Budi"
              }
              value={courierName}
              onChange={(e) => setCourierName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="ship-cost" className="label">
              {deliveryMethod === "third_party"
                ? "Biaya Ongkir Jasa Kirim (Rp)"
                : "Biaya Operasional / Tol / Parkir (Rp, opsional)"}
            </label>
            <input
              id="ship-cost"
              type="number"
              inputMode="numeric"
              min={0}
              className="input mt-1 h-9 tabular-nums"
              placeholder={
                deliveryMethod === "third_party" ? "Mis. 35000" : "Mis. 15000"
              }
              value={shippingCost}
              onChange={(e) => setShippingCost(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="ship-session" className="label">
              Sesi Pengiriman (opsional)
            </label>
            <select
              id="ship-session"
              className="input mt-1 h-9"
              value={deliverySession}
              onChange={(e) =>
                setDeliverySession(
                  e.target.value === "morning" || e.target.value === "afternoon"
                    ? e.target.value
                    : "",
                )
              }
            >
              <option value="">Belum ditentukan</option>
              <option value="morning">Sesi Pagi</option>
              <option value="afternoon">Sesi Sore</option>
            </select>
          </div>
          <div
            className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              className="btn-outline"
              disabled={busy}
              onClick={() => setShipModalOpen(false)}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={handleShip}
            >
              <Send size={14} aria-hidden="true" />
              {busy ? "Memproses..." : "Ya, Tandai Dikirim"}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        onConfirm={handleCancel}
        title="Batalkan Transfer"
        message={
          <span>
            Transfer <strong>{detail.code}</strong> akan dibatalkan dan seluruh
            stok dikembalikan ke batch lokasi asal.
          </span>
        }
        confirmText="Ya, Batalkan"
        busy={busy}
        danger
      />

      <Modal
        open={rejectOpen}
        onClose={() => !busy && setRejectOpen(false)}
        title="Tolak Transfer Masuk"
        size="md"
      >
        <div className="space-y-3.5">
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Stok dari transfer <strong>{detail.code}</strong> akan dikembalikan
            ke lokasi pengirim ({detail.fromLabel}).
          </p>
          <div>
            <label htmlFor="reject-reason" className="label">
              Alasan penolakan (opsional)
            </label>
            <textarea
              id="reject-reason"
              rows={2}
              maxLength={300}
              className="input mt-1"
              placeholder="Mis. barang salah kirim atau kemasan rusak..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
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
              onClick={() => setRejectOpen(false)}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn-primary bg-red-700 hover:bg-red-800"
              disabled={busy}
              onClick={handleReject}
            >
              {busy ? "Memproses..." : "Ya, Tolak Transfer"}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={confirmOpen}
        onClose={() => !busy && setConfirmOpen(false)}
        title="Konfirmasi Terima Transfer"
        size="lg"
      >
        <div className="space-y-3.5">
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Sesuaikan jumlah diterima jika ada susut transit. Selisih akan
            dicatat sebagai <strong>transfer_loss</strong> di lokasi pengirim.
          </p>
          <div className="space-y-2.5">
            {detail.items.map((it) => {
              const draft = receiveDrafts[it.id] ?? {
                receivedQty: String(it.quantity),
                lossReason: "",
              };
              const parsedQty = Number(draft.receivedQty);
              const loss =
                Number.isFinite(parsedQty) && parsedQty >= 0 && parsedQty <= it.quantity
                  ? it.quantity - parsedQty
                  : 0;
              return (
                <div
                  key={it.id}
                  className="rounded-xl bg-slate-50/90 p-3 text-xs space-y-2 dark:bg-slate-800/45"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm">{it.productName}</div>
                      <div style={{ color: "var(--muted)" }}>
                        Dikirim: {it.quantity} {it.unit}
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        className="btn-outline h-9 w-9 p-0"
                        aria-label={`Kurangi diterima ${it.productName}`}
                        onClick={() => {
                          const next = Math.max(0, (Number(draft.receivedQty) || 0) - 1);
                          setReceiveDrafts((prev) => ({
                            ...prev,
                            [it.id]: { ...draft, receivedQty: String(next) },
                          }));
                        }}
                      >
                        <Minus size={13} aria-hidden="true" />
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={it.quantity}
                        aria-label={`Qty diterima ${it.productName}`}
                        className="input h-9 w-16 px-2 text-center tabular-nums"
                        value={draft.receivedQty}
                        onChange={(e) =>
                          setReceiveDrafts((prev) => ({
                            ...prev,
                            [it.id]: { ...draft, receivedQty: e.target.value },
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="btn-outline h-9 w-9 p-0"
                        aria-label={`Tambah diterima ${it.productName}`}
                        onClick={() => {
                          const next = Math.min(
                            it.quantity,
                            (Number(draft.receivedQty) || 0) + 1,
                          );
                          setReceiveDrafts((prev) => ({
                            ...prev,
                            [it.id]: { ...draft, receivedQty: String(next) },
                          }));
                        }}
                      >
                        <Plus size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  {loss > 0 && (
                    <div>
                      <label htmlFor={`loss-reason-${it.id}`} className="label text-amber-700 dark:text-amber-300">
                        Alasan susut ({loss} {it.unit} hilang/rusak) *
                      </label>
                      <input
                        id={`loss-reason-${it.id}`}
                        type="text"
                        maxLength={300}
                        className="input mt-1 h-9 text-xs"
                        placeholder="Wajib diisi, mis. penyok saat pengiriman"
                        value={draft.lossReason}
                        onChange={(e) =>
                          setReceiveDrafts((prev) => ({
                            ...prev,
                            [it.id]: { ...draft, lossReason: e.target.value },
                          }))
                        }
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {totalDraftLoss > 0 && (
            <div className="rounded-xl bg-amber-50/80 p-3 space-y-2.5 text-xs dark:bg-amber-950/30">
              <div className="font-semibold text-amber-800 dark:text-amber-200">
                Bukti Foto Susut / Kerusakan (opsional, total susut{" "}
                {totalDraftLoss} unit)
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="loss-photo-input"
                    className="mb-1 block font-medium"
                    style={{ color: "var(--muted)" }}
                  >
                    Pilih Foto (JPG/PNG/WebP)
                  </label>
                  <input
                    id="loss-photo-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="block w-full text-xs file:mr-2 file:rounded-lg file:border-0 file:bg-[var(--card)] file:px-2.5 file:py-1.5 file:text-xs file:font-semibold"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setLossPhotoFile(f);
                    }}
                  />
                </div>
                <div>
                  <label
                    htmlFor="loss-photo-caption"
                    className="mb-1 block font-medium"
                    style={{ color: "var(--muted)" }}
                  >
                    Keterangan Foto (opsional)
                  </label>
                  <input
                    id="loss-photo-caption"
                    type="text"
                    maxLength={300}
                    className="input h-9 text-xs"
                    placeholder="Mis. box pojok penyok"
                    value={lossPhotoCaption}
                    onChange={(e) => setLossPhotoCaption(e.target.value)}
                  />
                </div>
              </div>
              <div style={{ color: "var(--muted)" }}>
                Foto akan dikompresi otomatis di perangkat sebelum diunggah.
              </div>
            </div>
          )}
          <div
            className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              className="btn-outline"
              disabled={busy}
              onClick={() => setConfirmOpen(false)}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={handleConfirmReceive}
            >
              {busy ? "Menyimpan..." : "Simpan Penerimaan"}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={editShippingOpen}
        onClose={() => !busy && setEditShippingOpen(false)}
        title="Edit Kurir & Ongkir Aktual"
        size="md"
      >
        <div className="space-y-3.5">
          <div>
            <span className="label">Metode Pengiriman</span>
            <div
              role="tablist"
              aria-label="Edit metode pengiriman"
              className="mt-1 grid grid-cols-2 gap-1 rounded-xl p-1"
              style={{ backgroundColor: "var(--hover)" }}
            >
              {(["internal_ops", "third_party"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={deliveryMethod === m}
                  onClick={() => {
                    setDeliveryMethod(m);
                  }}
                  className={cn(
                    "rounded-lg py-1.5 text-xs font-semibold transition",
                    deliveryMethod === m
                      ? "bg-brand text-white"
                      : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
                  )}
                >
                  {DELIVERY_METHOD_LABELS[m]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="edit-ship-courier" className="label">
              {deliveryMethod === "third_party"
                ? "Jasa Kirim / Driver"
                : "Nama Tim Operasional"}
            </label>
            <input
              id="edit-ship-courier"
              type="text"
              maxLength={100}
              className="input mt-1 h-9"
              placeholder={
                deliveryMethod === "third_party"
                  ? "Mis. Lalamove / GoSend"
                  : "Mis. Tim Ops - Pak Budi"
              }
              value={courierName}
              onChange={(e) => setCourierName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="edit-ship-session" className="label">
              Sesi Pengiriman
            </label>
            <select
              id="edit-ship-session"
              className="input mt-1 h-9"
              value={deliverySession}
              onChange={(e) =>
                setDeliverySession(
                  e.target.value === "morning" || e.target.value === "afternoon"
                    ? e.target.value
                    : "",
                )
              }
            >
              <option value="">Belum ditentukan</option>
              <option value="morning">Sesi Pagi</option>
              <option value="afternoon">Sesi Sore</option>
            </select>
          </div>
          <div>
            <label htmlFor="edit-ship-cost" className="label">
              {deliveryMethod === "third_party"
                ? "Biaya Ongkir Jasa Kirim (Rp)"
                : "Biaya Operasional / Tol / Parkir (Rp, opsional)"}
            </label>
            <input
              id="edit-ship-cost"
              type="number"
              inputMode="numeric"
              min={0}
              className="input mt-1 h-9 tabular-nums"
              placeholder={
                deliveryMethod === "third_party" ? "Mis. 42000" : "Mis. 15000"
              }
              value={shippingCost}
              onChange={(e) => setShippingCost(e.target.value)}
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
              onClick={() => setEditShippingOpen(false)}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={() => void handleSaveShipping()}
            >
              {busy ? "Menyimpan..." : "Simpan Info Kirim"}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => !busy && setEditOpen(false)}
        title="Edit Item Transfer (Pending)"
        size="lg"
      >
        <div className="space-y-3.5">
          <div className="space-y-2 max-h-[52dvh] overflow-y-auto pr-0.5">
            {editCandidates.map((batch) => {
              const p = productMap.get(batch.product_id);
              const currentQty = Number((editDrafts[batch.id] ?? "").trim()) || 0;
              return (
                <div
                  key={batch.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-slate-50/90 p-2.5 text-xs dark:bg-slate-800/45"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">
                      {p?.name ?? "Produk"}
                    </div>
                    <div style={{ color: "var(--muted)" }}>
                      {p?.sku} · Maks {batch.expired ? 0 : batch.maxEditableQty}{" "}
                      {p?.unit} · Prod {isoToWIBDisplay(batch.produced_at)}
                    </div>
                    {batch.expired && (
                      <div className="mt-0.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                        Expired — tidak dapat ditambah
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {batch.expired && currentQty > 0 && (
                      <button
                        type="button"
                        className="btn-outline h-9 px-2 text-[11px] text-red-600 dark:text-red-400"
                        onClick={() =>
                          setEditDrafts((prev) => ({
                            ...prev,
                            [batch.id]: "0",
                          }))
                        }
                      >
                        Kosongkan
                      </button>
                    )}
                    <div className="w-24">
                      <label htmlFor={`edit-batch-${batch.id}`} className="sr-only">
                        Qty transfer
                      </label>
                      <input
                        id={`edit-batch-${batch.id}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={batch.expired ? 0 : batch.maxEditableQty}
                        disabled={batch.expired && currentQty === 0}
                        className="input h-9 text-right tabular-nums"
                        placeholder="0"
                        value={editDrafts[batch.id] ?? ""}
                        onChange={(e) =>
                          setEditDrafts((prev) => ({
                            ...prev,
                            [batch.id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div
            className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              className="btn-outline"
              disabled={busy}
              onClick={() => setEditOpen(false)}
            >
              Batal
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={handleSaveEdit}
            >
              {busy ? "Menyimpan..." : "Simpan Perubahan"}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(previewPhoto)}
        onClose={() => setPreviewPhoto(null)}
        title={previewPhoto?.caption || previewPhoto?.fileName || "Foto Bukti Susut"}
        size="lg"
      >
        {previewPhoto && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-900">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/inventory/transfer-loss-photos/${previewPhoto.id}`}
                alt={previewPhoto.caption ?? previewPhoto.fileName}
                className="max-h-[70dvh] w-full object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: "var(--muted)" }}>
              <span>{previewPhoto.fileName}</span>
              <span className="tabular-nums">
                {isoToWIBDisplay(previewPhoto.createdAt)}
              </span>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletePhotoTarget)}
        onClose={() => !deletePhotoBusy && setDeletePhotoTarget(null)}
        onConfirm={() => void handleDeleteLossPhoto()}
        title="Hapus Foto Bukti Susut"
        message={
          deletePhotoTarget ? (
            <span>
              Hapus foto{" "}
              <strong>
                {deletePhotoTarget.caption || deletePhotoTarget.fileName}
              </strong>
              ? Tindakan ini akan menghapus file bukti secara permanen.
            </span>
          ) : null
        }
        confirmText="Hapus Foto"
        busy={deletePhotoBusy}
        danger
      />
    </div>
  );
}
