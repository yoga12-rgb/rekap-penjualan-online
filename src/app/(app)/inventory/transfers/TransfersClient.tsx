"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  ArrowRight,
  ClipboardList,
  Clock,
  Copy,
  Plus,
  Printer,
  Send,
} from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay } from "@/lib/date";
import type { CachedLocationRow } from "@/lib/mastersCache";
import { cn, formatIDR } from "@/lib/utils";
import { bulkShipTransfersAction } from "./actions";
import {
  buildCourierPackingListText,
  DELIVERY_METHOD_LABELS,
  DELIVERY_SESSION_LABELS,
  formatTransitDurationHours,
  getTransferStatusClass,
  isDelayedInTransit,
  TRANSFER_MODE_LABEL,
  TRANSFER_STATUS_LABEL,
  type InvDeliveryMethod,
  type InvTransferBoxKey,
  type InvTransferMode,
  type InvTransferStatus,
} from "./transferUtils";

export type TransferListItem = {
  id: string;
  code: string;
  mode: InvTransferMode;
  status: InvTransferStatus;
  fromLocationId: string;
  toLocationId: string;
  fromLabel: string;
  toLabel: string;
  courierName: string | null;
  deliverySession: "morning" | "afternoon" | null;
  deliveryMethod: InvDeliveryMethod | null;
  shippingCost: number;
  shippedAt: string | null;
  itemCount: number;
  totalQty: number;
  totalLoss: number;
  createdAt: string;
  items: Array<{
    productId: string;
    sku: string;
    productName: string;
    unit: string;
    quantity: number;
  }>;
};

function StatusBadge({
  status,
  delayedLabel,
}: {
  status: InvTransferStatus;
  delayedLabel?: string | null;
}) {
  const style = getTransferStatusClass(status);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
          style.pillClass,
        )}
      >
        <span
          className={cn("h-1.5 w-1.5 rounded-full", style.dotClass)}
          aria-hidden="true"
        />
        {TRANSFER_STATUS_LABEL[status]}
      </span>
      {delayedLabel && (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-red-700 dark:bg-red-950/50 dark:text-red-300">
          <Clock size={11} aria-hidden="true" />
          Telat {delayedLabel}
        </span>
      )}
    </div>
  );
}

export function TransfersClient({
  isAdmin,
  myOutletId,
  initialNowMs,
  box,
  canHaveOutletBoxes,
  statusFilter,
  outletFilter,
  locations,
  rows,
  incomingCount,
  outgoingCount,
  loadError,
}: {
  isAdmin: boolean;
  myOutletId: string | null;
  initialNowMs: number;
  box: InvTransferBoxKey;
  canHaveOutletBoxes: boolean;
  statusFilter: string;
  outletFilter: string;
  locations: CachedLocationRow[];
  rows: TransferListItem[];
  incomingCount: number;
  outgoingCount: number;
  loadError: string | null;
}) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkShipOpen, setBulkShipOpen] = useState(false);
  const [courierName, setCourierName] = useState("");
  const [deliverySession, setDeliverySession] = useState<"morning" | "afternoon">(
    "morning",
  );
  const [deliveryMethod, setDeliveryMethod] =
    useState<InvDeliveryMethod>("internal_ops");
  const [shippingCost, setShippingCost] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [packingOpen, setPackingOpen] = useState(false);

  const tabs: Array<{ key: InvTransferBoxKey; label: string; badge?: number }> = [
    ...(canHaveOutletBoxes
      ? [
          { key: "incoming" as const, label: "Masuk", badge: incomingCount },
          { key: "outgoing" as const, label: "Keluar", badge: outgoingCount },
        ]
      : []),
    { key: "history", label: "Riwayat" },
    { key: "all", label: "Semua" },
  ];

  const selectablePendingRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.status === "pending" &&
          r.mode === "two_way" &&
          (isAdmin || r.fromLocationId === myOutletId),
      ),
    [rows, isAdmin, myOutletId],
  );

  const selectedRows = useMemo(
    () => rows.filter((r) => selectedIds.includes(r.id)),
    [rows, selectedIds],
  );
  const selectedPendingIds = useMemo(
    () =>
      selectedRows
        .filter(
          (r) =>
            r.status === "pending" &&
            r.mode === "two_way" &&
            (isAdmin || r.fromLocationId === myOutletId),
        )
        .map((r) => r.id),
    [selectedRows, isAdmin, myOutletId],
  );

  const packingText = useMemo(
    () =>
      buildCourierPackingListText({
        courierName,
        deliverySession,
        deliveryMethod,
        shippingCost: Number(shippingCost) || 0,
        transfers: selectedRows.map((r) => ({
          code: r.code,
          toLabel: r.toLabel,
          courierName: r.courierName,
          deliverySession: r.deliverySession,
          items: r.items,
        })),
      }),
    [selectedRows, courierName, deliverySession, deliveryMethod, shippingCost],
  );

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleSelectAllPending() {
    const allIds = selectablePendingRows.map((r) => r.id);
    if (allIds.length === 0) return;
    const allSelected = allIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : allIds);
  }

  function pushParams(next: {
    box?: InvTransferBoxKey;
    status?: string;
    outlet?: string;
  }) {
    setSelectedIds([]);
    const params = new URLSearchParams();
    const targetBox = next.box ?? box;
    params.set("box", targetBox);
    if (targetBox === "all") {
      const s = next.status ?? statusFilter;
      const o = next.outlet ?? outletFilter;
      if (s) params.set("status", s);
      if (o) params.set("outlet", o);
    }
    router.push(`/inventory/transfers?${params.toString()}`);
  }

  async function handleBulkShipSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedPendingIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    const res = await bulkShipTransfersAction({
      transfer_ids: selectedPendingIds,
      courier_name: courierName.trim() || null,
      delivery_session: deliverySession,
      delivery_method: deliveryMethod,
      shipping_cost: Math.max(0, Math.round(Number(shippingCost) || 0)),
    });
    setBulkBusy(false);
    if (res.error) {
      toast(res.error, "error");
      return;
    }
    toast(
      `${res.count ?? selectedPendingIds.length} surat transfer ditandai dikirim.`,
      "success",
    );
    setBulkShipOpen(false);
    setShippingCost("");
    setSelectedIds([]);
    router.refresh();
  }

  async function handleCopyPackingList() {
    try {
      await navigator.clipboard.writeText(packingText);
      toast("Surat jalan / packing list kurir disalin.", "success");
    } catch {
      toast("Gagal menyalin otomatis. Salin manual dari kotak teks.", "error");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Transfer Stok
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Kelola perpindahan stok antar Central Kitchen dan outlet dengan
            kirim massal, packing list kurir, dan konfirmasi terima parsial.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton />
          <Link
            href="/inventory/transfers/new"
            className="btn-primary h-9 text-xs sm:text-sm"
          >
            <Plus size={15} aria-hidden="true" />
            Buat Transfer
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Kotak transfer"
          className="inline-flex flex-wrap gap-1 rounded-xl p-1"
          style={{ backgroundColor: "var(--hover)" }}
        >
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={box === tab.key}
              onClick={() => pushParams({ box: tab.key })}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                box === tab.key
                  ? "bg-brand text-white"
                  : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
              )}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge > 0 && (
                <span
                  className={cn(
                    "inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums",
                    box === tab.key
                      ? "bg-white/25 text-white"
                      : "bg-red-600 text-white",
                  )}
                >
                  {tab.badge > 99 ? "99+" : tab.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {selectablePendingRows.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-outline h-8 px-2.5 text-xs"
              onClick={toggleSelectAllPending}
            >
              {selectablePendingRows.every((r) => selectedIds.includes(r.id))
                ? "Batal Pilih"
                : `Pilih Semua Pending (${selectablePendingRows.length})`}
            </button>
            {selectedRows.length > 0 && (
              <>
                <button
                  type="button"
                  className="btn-outline h-8 px-2.5 text-xs"
                  onClick={() => setPackingOpen(true)}
                >
                  <ClipboardList size={14} aria-hidden="true" />
                  Packing List ({selectedRows.length})
                </button>
                {selectedPendingIds.length > 0 && (
                  <button
                    type="button"
                    className="btn-primary h-8 px-2.5 text-xs"
                    onClick={() => setBulkShipOpen(true)}
                  >
                    <Send size={14} aria-hidden="true" />
                    Kirim Terpilih ({selectedPendingIds.length})
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {box === "all" && (
        <div className="card p-3 sm:p-3.5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label htmlFor="tr-filter-status" className="label">
                Status
              </label>
              <select
                id="tr-filter-status"
                className="input mt-1 h-9"
                value={statusFilter}
                onChange={(e) => pushParams({ status: e.target.value })}
              >
                <option value="">Semua Status</option>
                {(
                  Object.keys(TRANSFER_STATUS_LABEL) as InvTransferStatus[]
                ).map((s) => (
                  <option key={s} value={s}>
                    {TRANSFER_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tr-filter-outlet" className="label">
                Lokasi Terlibat
              </label>
              <select
                id="tr-filter-outlet"
                className="input mt-1 h-9"
                value={outletFilter}
                onChange={(e) => pushParams({ outlet: e.target.value })}
              >
                <option value="">Semua Lokasi</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.code ? `${loc.code} · ${loc.name}` : loc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {loadError ? (
        <ErrorState title="Gagal memuat daftar transfer" message={loadError} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={ArrowLeftRight}
          title="Belum ada transfer"
          description={
            box === "incoming"
              ? "Tidak ada kiriman masuk yang menunggu konfirmasi saat ini."
              : box === "outgoing"
                ? "Tidak ada kiriman keluar yang sedang berjalan."
                : "Belum ada data transfer yang sesuai dengan filter."
          }
          action={
            <Link href="/inventory/transfers/new" className="btn-primary">
              <Plus size={15} aria-hidden="true" />
              Buat Transfer Baru
            </Link>
          }
        />
      ) : (
        <>
          <div className="space-y-2.5 sm:hidden">
            {rows.map((row) => {
              const canSelect =
                row.status === "pending" &&
                row.mode === "two_way" &&
                (isAdmin || row.fromLocationId === myOutletId);
              const delayed = isDelayedInTransit(
                row.status,
                row.shippedAt,
                initialNowMs,
                3,
              );
              return (
                <div key={row.id} className="card space-y-2 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {canSelect && (
                        <input
                          id={`mob-tr-chk-${row.id}`}
                          type="checkbox"
                          aria-label={`Pilih transfer ${row.code}`}
                          checked={selectedIds.includes(row.id)}
                          onChange={() => toggleSelect(row.id)}
                          className="mt-0.5 h-4 w-4 rounded accent-brand shrink-0"
                        />
                      )}
                      <Link
                        href={`/inventory/transfers/${row.id}`}
                        className="min-w-0"
                      >
                        <div className="font-mono text-xs font-bold truncate">
                          {row.code}
                        </div>
                        <div
                          className="text-xs"
                          style={{ color: "var(--muted)" }}
                        >
                          {isoToWIBDisplay(row.createdAt)}
                        </div>
                      </Link>
                    </div>
                    <StatusBadge
                      status={row.status}
                      delayedLabel={
                        delayed
                          ? formatTransitDurationHours(
                              row.shippedAt,
                              initialNowMs,
                            )
                          : null
                      }
                    />
                  </div>
                  <Link
                    href={`/inventory/transfers/${row.id}`}
                    className="block rounded-xl bg-slate-50/90 px-3 py-2 text-xs space-y-1 dark:bg-slate-800/45"
                  >
                    <div className="font-medium truncate">
                      {row.fromLabel} → {row.toLabel}
                    </div>
                    {(row.courierName ||
                      row.deliverySession ||
                      row.deliveryMethod ||
                      row.shippingCost > 0) && (
                      <div style={{ color: "var(--muted)" }}>
                        {[
                          row.deliveryMethod
                            ? DELIVERY_METHOD_LABELS[row.deliveryMethod]
                            : null,
                          row.courierName ? `Kurir: ${row.courierName}` : null,
                          row.deliverySession
                            ? DELIVERY_SESSION_LABELS[row.deliverySession]
                            : null,
                          row.shippingCost > 0
                            ? formatIDR(row.shippingCost)
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    )}
                    <div
                      className="flex items-center justify-between gap-2 tabular-nums"
                      style={{ color: "var(--muted)" }}
                    >
                      <span>
                        {row.itemCount} item · {row.totalQty} unit
                      </span>
                      {row.totalLoss > 0 && (
                        <span className="font-semibold text-amber-700 dark:text-amber-300">
                          Susut {row.totalLoss}
                        </span>
                      )}
                    </div>
                  </Link>
                </div>
              );
            })}
          </div>

          <div className="hidden sm:block card overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th className="w-10">
                    <span className="sr-only">Pilih</span>
                  </th>
                  <th>Kode</th>
                  <th>Rute</th>
                  <th>Kurir / Sesi</th>
                  <th className="text-right">Qty</th>
                  <th>Status</th>
                  <th>Dibuat (WIB)</th>
                  <th className="text-right">Detail</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const canSelect =
                    row.status === "pending" &&
                    row.mode === "two_way" &&
                    (isAdmin || row.fromLocationId === myOutletId);
                  const delayed = isDelayedInTransit(
                    row.status,
                    row.shippedAt,
                    initialNowMs,
                    3,
                  );
                  return (
                    <tr key={row.id} className="tabular-nums">
                      <td>
                        {canSelect && (
                          <input
                            id={`desk-tr-chk-${row.id}`}
                            type="checkbox"
                            aria-label={`Pilih transfer ${row.code}`}
                            checked={selectedIds.includes(row.id)}
                            onChange={() => toggleSelect(row.id)}
                            className="h-4 w-4 rounded accent-brand"
                          />
                        )}
                      </td>
                      <td className="font-mono text-xs font-bold">
                        <Link
                          href={`/inventory/transfers/${row.id}`}
                          className="hover:underline text-[color:var(--fg)]"
                        >
                          {row.code}
                        </Link>
                      </td>
                      <td className="text-xs">
                        <div>
                          {row.fromLabel} → {row.toLabel}
                        </div>
                        <div style={{ color: "var(--muted)" }}>
                          {TRANSFER_MODE_LABEL[row.mode]}
                        </div>
                      </td>
                      <td
                        className="text-xs whitespace-nowrap"
                        style={{ color: "var(--muted)" }}
                      >
                        <div>
                          {row.courierName ||
                            (row.deliveryMethod
                              ? DELIVERY_METHOD_LABELS[row.deliveryMethod]
                              : "-")}
                        </div>
                        <div className="text-[11px] tabular-nums">
                          {[
                            row.courierName && row.deliveryMethod
                              ? DELIVERY_METHOD_LABELS[row.deliveryMethod]
                              : null,
                            row.deliverySession
                              ? DELIVERY_SESSION_LABELS[row.deliverySession]
                              : null,
                            row.shippingCost > 0
                              ? formatIDR(row.shippingCost)
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </td>
                      <td className="text-right">
                        <span className="font-semibold">
                          {row.totalQty.toLocaleString("id-ID")}
                        </span>
                        <span
                          className="text-xs"
                          style={{ color: "var(--muted)" }}
                        >
                          {" "}
                          ({row.itemCount} item)
                        </span>
                        {row.totalLoss > 0 && (
                          <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                            Susut {row.totalLoss}
                          </div>
                        )}
                      </td>
                      <td>
                        <StatusBadge
                          status={row.status}
                          delayedLabel={
                            delayed
                              ? formatTransitDurationHours(
                                  row.shippedAt,
                                  initialNowMs,
                                )
                              : null
                          }
                        />
                      </td>
                      <td
                        className="text-xs whitespace-nowrap"
                        style={{ color: "var(--muted)" }}
                      >
                        {isoToWIBDisplay(row.createdAt)}
                      </td>
                      <td className="text-right">
                        <Link
                          href={`/inventory/transfers/${row.id}`}
                          className="btn-outline h-8 px-2.5 text-xs"
                        >
                          Buka
                          <ArrowRight size={13} aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        open={bulkShipOpen}
        onClose={() => !bulkBusy && setBulkShipOpen(false)}
        title={`Kirim Massal (${selectedPendingIds.length} Surat)`}
        size="md"
      >
        <form onSubmit={handleBulkShipSubmit} className="space-y-4">
          <div className="rounded-xl bg-slate-50/90 p-3 text-xs dark:bg-slate-800/45">
            Seluruh <strong>{selectedPendingIds.length} surat transfer</strong>{" "}
            berstatus pending akan berubah menjadi{" "}
            <strong>Dalam Perjalanan</strong> sekaligus.
          </div>

          <div>
            <span
              className="mb-1 block text-xs font-semibold"
              style={{ color: "var(--muted)" }}
            >
              Metode Pengiriman
            </span>
            <div
              role="tablist"
              aria-label="Metode pengiriman rombongan"
              className="grid grid-cols-2 gap-1 rounded-xl p-1"
              style={{ backgroundColor: "var(--hover)" }}
            >
              {(["internal_ops", "third_party"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={deliveryMethod === m}
                  onClick={() => setDeliveryMethod(m)}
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
            <label
              htmlFor="bulk-ship-courier"
              className="mb-1 block text-xs font-semibold"
              style={{ color: "var(--muted)" }}
            >
              {deliveryMethod === "third_party"
                ? "Jasa Kirim / Driver (opsional)"
                : "Nama Tim Operasional (opsional)"}
            </label>
            <input
              id="bulk-ship-courier"
              type="text"
              maxLength={100}
              className="input h-10"
              placeholder={
                deliveryMethod === "third_party"
                  ? "Misal: Lalamove / GoSend / Kurir Instan"
                  : "Misal: Tim Ops - Budi"
              }
              value={courierName}
              onChange={(e) => setCourierName(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="bulk-ship-cost"
              className="mb-1 block text-xs font-semibold"
              style={{ color: "var(--muted)" }}
            >
              {deliveryMethod === "third_party"
                ? "Total Ongkir Jasa Kirim (Rp)"
                : "Biaya Operasional / Tol / Parkir (Rp, opsional)"}
            </label>
            <input
              id="bulk-ship-cost"
              type="number"
              inputMode="numeric"
              min={0}
              className="input h-10 tabular-nums"
              placeholder={deliveryMethod === "third_party" ? "Mis. 75000" : "0"}
              value={shippingCost}
              onChange={(e) => setShippingCost(e.target.value)}
            />
            <p className="mt-1 text-[11px]" style={{ color: "var(--muted)" }}>
              Total biaya dibagi rata ke {selectedPendingIds.length} surat agar
              tidak terhitung ganda.
            </p>
          </div>

          <div>
            <label
              htmlFor="bulk-ship-session"
              className="mb-1 block text-xs font-semibold"
              style={{ color: "var(--muted)" }}
            >
              Sesi Pengiriman
            </label>
            <select
              id="bulk-ship-session"
              className="input h-10"
              value={deliverySession}
              onChange={(e) =>
                setDeliverySession(
                  e.target.value === "afternoon" ? "afternoon" : "morning",
                )
              }
            >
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
              disabled={bulkBusy}
              onClick={() => setBulkShipOpen(false)}
            >
              Batal
            </button>
            <button type="submit" className="btn-primary" disabled={bulkBusy}>
              <Send size={15} aria-hidden="true" />
              {bulkBusy ? "Mengirim..." : "Tandai Semua Dikirim"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={packingOpen}
        onClose={() => setPackingOpen(false)}
        title="Surat Jalan & Packing List Kurir"
        size="lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pack-method"
                className="mb-1 block text-xs font-semibold"
                style={{ color: "var(--muted)" }}
              >
                Metode Kirim
              </label>
              <select
                id="pack-method"
                className="input h-9"
                value={deliveryMethod}
                onChange={(e) =>
                  setDeliveryMethod(
                    e.target.value === "third_party"
                      ? "third_party"
                      : "internal_ops",
                  )
                }
              >
                <option value="internal_ops">Tim Operasional</option>
                <option value="third_party">Jasa Kirim</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="pack-cost"
                className="mb-1 block text-xs font-semibold"
                style={{ color: "var(--muted)" }}
              >
                {deliveryMethod === "third_party"
                  ? "Ongkir Jasa Kirim (Rp)"
                  : "Biaya Ops / Tol (Rp, opsional)"}
              </label>
              <input
                id="pack-cost"
                type="number"
                inputMode="numeric"
                min={0}
                className="input h-9 tabular-nums"
                placeholder="0"
                value={shippingCost}
                onChange={(e) => setShippingCost(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="pack-courier"
                className="mb-1 block text-xs font-semibold"
                style={{ color: "var(--muted)" }}
              >
                Nama Kurir
              </label>
              <input
                id="pack-courier"
                type="text"
                className="input h-9"
                placeholder="Opsional"
                value={courierName}
                onChange={(e) => setCourierName(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="pack-session"
                className="mb-1 block text-xs font-semibold"
                style={{ color: "var(--muted)" }}
              >
                Sesi Kirim
              </label>
              <select
                id="pack-session"
                className="input h-9"
                value={deliverySession}
                onChange={(e) =>
                  setDeliverySession(
                    e.target.value === "afternoon" ? "afternoon" : "morning",
                  )
                }
              >
                <option value="morning">Sesi Pagi</option>
                <option value="afternoon">Sesi Sore</option>
              </select>
            </div>
          </div>

          <label htmlFor="pack-preview-text" className="sr-only">
            Isi surat jalan kurir
          </label>
          <textarea
            id="pack-preview-text"
            readOnly
            rows={14}
            className="input py-3 font-mono text-xs leading-relaxed"
            value={packingText}
          />

          <div
            className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              className="btn-outline"
              onClick={() => window.print()}
            >
              <Printer size={15} aria-hidden="true" />
              Cetak
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleCopyPackingList()}
            >
              <Copy size={15} aria-hidden="true" />
              Salin WA Kurir
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
