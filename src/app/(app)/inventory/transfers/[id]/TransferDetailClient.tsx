"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Minus,
  Pencil,
  Plus,
  Send,
  XCircle,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay } from "@/lib/date";
import type { CachedInvProductRow } from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import type { InvActiveBatchRow } from "../../inventoryData";
import {
  cancelTransferAction,
  confirmTransferAction,
  rejectTransferAction,
  shipTransferAction,
  updateTransferItemsAction,
} from "../actions";
import {
  getTransferStatusClass,
  TRANSFER_MODE_LABEL,
  TRANSFER_STATUS_LABEL,
  validatePartialReceiveItems,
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
  isAdmin,
  canSend,
  canReceive,
  editableBatches,
  products,
}: {
  detail: TransferDetailData;
  isAdmin: boolean;
  canSend: boolean;
  canReceive: boolean;
  editableBatches: InvActiveBatchRow[];
  products: CachedInvProductRow[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const [shipConfirmOpen, setShipConfirmOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [receiveDrafts, setReceiveDrafts] = useState<
    Record<string, PartialReceiveDraft>
  >({});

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
      }))
      .filter((b) => b.maxEditableQty > 0);
  }, [editableBatches, detail.items]);

  const showEdit = detail.status === "pending" && (canSend || isAdmin);
  const showShip =
    detail.mode === "two_way" &&
    detail.status === "pending" &&
    (canSend || isAdmin);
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

  const statusStyle = getTransferStatusClass(detail.status);

  function openConfirmModal() {
    const init: Record<string, PartialReceiveDraft> = {};
    for (const it of detail.items) {
      init[it.id] = { receivedQty: String(it.quantity), lossReason: "" };
    }
    setReceiveDrafts(init);
    setConfirmOpen(true);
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
    const res = await shipTransferAction(detail.id);
    setBusy(false);
    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Transfer ditandai sedang dikirim.", "success");
    setShipConfirmOpen(false);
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
    setBusy(false);
    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast(
      validation.totalLoss > 0
        ? `Transfer diterima (${validation.totalReceived} unit, susut ${validation.totalLoss} unit).`
        : "Transfer berhasil diterima utuh.",
      "success",
    );
    setConfirmOpen(false);
    router.refresh();
  }

  async function handleSaveEdit() {
    if (busy) return;
    const itemsPayload: Array<{ source_batch_id: string; quantity: number }> = [];
    for (const batch of editCandidates) {
      const raw = (editDrafts[batch.id] ?? "").trim();
      if (!raw || raw === "0") continue;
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
            {showShip && (
              <button
                type="button"
                className="btn-outline h-9 text-xs"
                onClick={() => setShipConfirmOpen(true)}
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

      <ConfirmDialog
        open={shipConfirmOpen}
        onClose={() => setShipConfirmOpen(false)}
        onConfirm={handleShip}
        title="Tandai Transfer Dikirim"
        message={
          <span>
            Ubah status transfer <strong>{detail.code}</strong> menjadi{" "}
            <strong>Dalam Perjalanan</strong>?
          </span>
        }
        confirmText="Ya, Tandai Dikirim"
        busy={busy}
        danger={false}
      />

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
        open={editOpen}
        onClose={() => !busy && setEditOpen(false)}
        title="Edit Item Transfer (Pending)"
        size="lg"
      >
        <div className="space-y-3.5">
          <div className="space-y-2 max-h-[52dvh] overflow-y-auto pr-0.5">
            {editCandidates.map((batch) => {
              const p = productMap.get(batch.product_id);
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
                      {p?.sku} · Maks {batch.maxEditableQty} {p?.unit} · Prod{" "}
                      {isoToWIBDisplay(batch.produced_at)}
                    </div>
                  </div>
                  <div className="w-24 shrink-0">
                    <label htmlFor={`edit-batch-${batch.id}`} className="sr-only">
                      Qty transfer
                    </label>
                    <input
                      id={`edit-batch-${batch.id}`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={batch.maxEditableQty}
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
    </div>
  );
}
