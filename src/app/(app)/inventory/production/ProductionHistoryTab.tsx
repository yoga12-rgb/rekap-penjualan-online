"use client";

import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  History,
  Pencil,
  RotateCw,
  Trash2,
} from "lucide-react";
import { toast } from "@/components/Toast";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { isoToWIBDisplay } from "@/lib/date";
import type { CachedLocationRow } from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import {
  editProductionQtyAction,
  voidProductionAction,
  type ProductionHistoryRow,
} from "./actions";
import { shiftIsoDate } from "./productionForecast";

function BatchStatusIndicator({ row }: { row: ProductionHistoryRow }) {
  if (row.voided) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-red-700 dark:bg-red-950/50 dark:text-red-300">
        <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
        Dibatalkan
      </span>
    );
  }
  if (row.remainingQty <= 0) {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
        style={{ color: "var(--muted)" }}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400 dark:bg-slate-500" aria-hidden="true" />
        Habis
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap text-emerald-700 dark:text-emerald-300">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
      Aktif
    </span>
  );
}

export function ProductionHistoryTab({
  isAdmin,
  locations,
  todayDate,
  rows,
  date,
  locationFilter,
  loading,
  error,
  onChangeDate,
  onChangeLocation,
  onReload,
}: {
  isAdmin: boolean;
  locations: CachedLocationRow[];
  todayDate: string;
  rows: ProductionHistoryRow[];
  date: string;
  locationFilter: string;
  loading: boolean;
  error: string | null;
  onChangeDate: (nextDate: string) => void;
  onChangeLocation: (nextLoc: string) => void;
  onReload: () => void;
}) {
  const [editTarget, setEditTarget] = useState<ProductionHistoryRow | null>(null);
  const [editQty, setEditQty] = useState("");
  const [editReason, setEditReason] = useState("");
  const [editBusy, setEditBusy] = useState(false);

  const [voidTarget, setVoidTarget] = useState<ProductionHistoryRow | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidBusy, setVoidBusy] = useState(false);

  function openEditModal(row: ProductionHistoryRow) {
    setEditTarget(row);
    setEditQty(String(row.initialQty));
    setEditReason("");
  }

  function openVoidModal(row: ProductionHistoryRow) {
    setVoidTarget(row);
    setVoidReason("");
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    const nextQty = Number(editQty);
    const usedQty = Math.max(0, editTarget.initialQty - editTarget.remainingQty);
    if (!Number.isInteger(nextQty) || nextQty < 1) {
      toast("Qty baru harus bilangan bulat minimal 1.", "error");
      return;
    }
    if (nextQty < usedQty) {
      toast(
        `Qty baru tidak boleh kurang dari qty terpakai (${usedQty}).`,
        "error",
      );
      return;
    }

    setEditBusy(true);
    const res = await editProductionQtyAction({
      batch_id: editTarget.batchId,
      new_qty: nextQty,
      reason: editReason.trim() || null,
    });
    setEditBusy(false);

    if (res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Qty batch produksi berhasil diperbarui.", "success");
    setEditTarget(null);
    onReload();
  }

  async function submitVoid(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget) return;
    setVoidBusy(true);
    const res = await voidProductionAction({
      batch_id: voidTarget.batchId,
      reason: voidReason.trim() || null,
    });
    setVoidBusy(false);

    if (res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Batch produksi berhasil dibatalkan.", "success");
    setVoidTarget(null);
    onReload();
  }

  const editUsedQty = editTarget
    ? Math.max(0, editTarget.initialQty - editTarget.remainingQty)
    : 0;

  return (
    <div className="space-y-4">
      <div className="card p-3 sm:p-4">
        <div className="flex flex-wrap items-end gap-2.5">
          <div>
            <label
              htmlFor="hist-date"
              className="mb-1 block text-xs font-semibold"
              style={{ color: "var(--muted)" }}
            >
              Tanggal (WIB)
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Hari sebelumnya"
                className="btn-outline h-9 w-9 p-0 shrink-0"
                onClick={() => onChangeDate(shiftIsoDate(date, -1))}
                disabled={loading}
              >
                <ChevronLeft size={15} aria-hidden="true" />
              </button>
              <input
                id="hist-date"
                type="date"
                className="input h-9"
                value={date}
                onChange={(e) => {
                  if (e.target.value) onChangeDate(e.target.value);
                }}
              />
              <button
                type="button"
                aria-label="Hari berikutnya"
                className="btn-outline h-9 w-9 p-0 shrink-0"
                onClick={() => onChangeDate(shiftIsoDate(date, 1))}
                disabled={loading}
              >
                <ChevronRight size={15} aria-hidden="true" />
              </button>
              {date !== todayDate && (
                <button
                  type="button"
                  className="btn-ghost h-9 px-2.5 text-xs shrink-0"
                  onClick={() => onChangeDate(todayDate)}
                >
                  Hari ini
                </button>
              )}
            </div>
          </div>

          {isAdmin ? (
            <div className="min-w-[180px] flex-1 sm:flex-none">
              <label
                htmlFor="hist-location"
                className="mb-1 block text-xs font-semibold"
                style={{ color: "var(--muted)" }}
              >
                Lokasi
              </label>
              <select
                id="hist-location"
                className="input h-9"
                value={locationFilter}
                onChange={(e) => onChangeLocation(e.target.value)}
              >
                <option value="all">Semua Lokasi</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.code ? `${loc.code} — ${loc.name}` : loc.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex h-9 items-center rounded-xl bg-slate-50/90 px-3 text-xs font-medium dark:bg-slate-800/45">
              <span style={{ color: "var(--muted)" }}>Lokasi:</span>&nbsp;
              <strong>{locations[0]?.name ?? "Produksi"}</strong>
            </div>
          )}

          <button
            type="button"
            className="btn-outline h-9 text-xs sm:text-sm"
            onClick={onReload}
            disabled={loading}
          >
            <RotateCw
              size={14}
              className={cn(loading && "motion-safe:animate-spin")}
              aria-hidden="true"
            />
            {loading ? "Memuat..." : "Muat Ulang"}
          </button>
        </div>
      </div>

      {error ? (
        <ErrorState
          title="Gagal memuat riwayat produksi"
          message={error}
          onRetry={onReload}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={History}
          title="Belum ada batch pada tanggal ini"
          description="Catat produksi dapur atau stok masuk non-perishable, atau pilih tanggal lain."
        />
      ) : (
        <>
          <div className="space-y-2.5 md:hidden">
            {rows.map((row) => {
              const canVoid = !row.voided && row.remainingQty > 0;
              return (
                <div key={row.id} className="card space-y-2.5 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {row.productName}
                      </div>
                      <div
                        className="text-xs tabular-nums"
                        style={{ color: "var(--muted)" }}
                      >
                        {row.sku} ·{" "}
                        {row.movementType === "production_in"
                          ? "Produksi"
                          : "Stok Masuk"}{" "}
                        · {row.locationCode ? `${row.locationCode} ` : ""}
                        {row.locationName}
                      </div>
                    </div>
                    <BatchStatusIndicator row={row} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs tabular-nums dark:bg-slate-800/45">
                    <div>
                      <div style={{ color: "var(--muted)" }}>Sisa / Awal</div>
                      <div className="font-bold text-[color:var(--fg)]">
                        {row.remainingQty.toLocaleString("id-ID")} /{" "}
                        {row.initialQty.toLocaleString("id-ID")} {row.unit}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: "var(--muted)" }}>Waktu Input</div>
                      <div className="font-medium text-[color:var(--fg)]">
                        {isoToWIBDisplay(row.occurredAt)}
                      </div>
                    </div>
                  </div>

                  {row.notes && (
                    <p className="text-xs" style={{ color: "var(--muted)" }}>
                      Catatan: {row.notes}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs" style={{ color: "var(--muted)" }}>
                      {row.createdByName ?? "Admin"}
                    </span>
                    {isAdmin && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          className="btn-outline h-8 px-2.5 text-xs"
                          disabled={row.voided}
                          onClick={() => openEditModal(row)}
                        >
                          <Pencil size={13} aria-hidden="true" />
                          Edit Qty
                        </button>
                        <button
                          type="button"
                          className="inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950/40"
                          disabled={!canVoid}
                          onClick={() => openVoidModal(row)}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          Batalkan
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block card overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Waktu (WIB)</th>
                  <th>Jenis</th>
                  <th>Lokasi</th>
                  <th>Produk</th>
                  <th className="text-right">Sisa / Awal</th>
                  <th>Kedaluwarsa</th>
                  <th>Status</th>
                  <th>Petugas</th>
                  {isAdmin && <th className="text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const canVoid = !row.voided && row.remainingQty > 0;
                  return (
                    <tr key={row.id} className="tabular-nums">
                      <td className="whitespace-nowrap">
                        {isoToWIBDisplay(row.occurredAt)}
                      </td>
                      <td className="whitespace-nowrap">
                        {row.movementType === "production_in"
                          ? "Produksi"
                          : "Stok Masuk"}
                      </td>
                      <td className="whitespace-nowrap">
                        {row.locationCode
                          ? `${row.locationCode} · ${row.locationName}`
                          : row.locationName}
                      </td>
                      <td>
                        <div className="font-medium">{row.productName}</div>
                        <div
                          className="text-xs"
                          style={{ color: "var(--muted)" }}
                        >
                          {row.sku}
                          {row.notes ? ` · ${row.notes}` : ""}
                        </div>
                      </td>
                      <td className="text-right whitespace-nowrap font-semibold">
                        {row.remainingQty.toLocaleString("id-ID")} /{" "}
                        {row.initialQty.toLocaleString("id-ID")} {row.unit}
                      </td>
                      <td
                        className="whitespace-nowrap text-xs"
                        style={{ color: "var(--muted)" }}
                      >
                        {row.expiresAt ? isoToWIBDisplay(row.expiresAt) : "-"}
                      </td>
                      <td>
                        <BatchStatusIndicator row={row} />
                      </td>
                      <td
                        className="whitespace-nowrap text-xs"
                        style={{ color: "var(--muted)" }}
                      >
                        {row.createdByName ?? "-"}
                      </td>
                      {isAdmin && (
                        <td className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              className="btn-outline h-8 px-2.5 text-xs"
                              disabled={row.voided}
                              onClick={() => openEditModal(row)}
                            >
                              <Pencil size={13} aria-hidden="true" />
                              Edit
                            </button>
                            <button
                              type="button"
                              className="inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950/40"
                              disabled={!canVoid}
                              onClick={() => openVoidModal(row)}
                            >
                              <Trash2 size={13} aria-hidden="true" />
                              Void
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        open={Boolean(editTarget)}
        onClose={() => !editBusy && setEditTarget(null)}
        title="Edit Qty Batch Produksi"
        size="md"
      >
        {editTarget && (
          <form onSubmit={submitEdit} className="space-y-4">
            <div className="rounded-xl bg-slate-50/90 p-3 text-sm dark:bg-slate-800/45">
              <div className="font-semibold">
                {editTarget.sku} — {editTarget.productName}
              </div>
              <div
                className="mt-0.5 text-xs tabular-nums"
                style={{ color: "var(--muted)" }}
              >
                Qty awal: {editTarget.initialQty} {editTarget.unit} · Sisa:{" "}
                {editTarget.remainingQty} · Terpakai: {editUsedQty}
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-batch-qty"
                className="mb-1 block text-xs font-semibold"
                style={{ color: "var(--muted)" }}
              >
                Qty Baru (minimal {Math.max(1, editUsedQty)})
              </label>
              <input
                id="edit-batch-qty"
                type="number"
                min={Math.max(1, editUsedQty)}
                step={1}
                inputMode="numeric"
                className="input h-10 tabular-nums"
                value={editQty}
                onChange={(e) => setEditQty(e.target.value)}
                required
              />
            </div>

            <div>
              <label
                htmlFor="edit-batch-reason"
                className="mb-1 block text-xs font-semibold"
                style={{ color: "var(--muted)" }}
              >
                Alasan Perubahan (opsional)
              </label>
              <input
                id="edit-batch-reason"
                type="text"
                maxLength={500}
                className="input h-10"
                placeholder="Misal: salah catat jumlah loyang"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
              />
            </div>

            <div
              className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
              style={{ borderColor: "var(--border)" }}
            >
              <button
                type="button"
                className="btn-outline"
                disabled={editBusy}
                onClick={() => setEditTarget(null)}
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn-primary"
                disabled={editBusy}
              >
                {editBusy ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(voidTarget)}
        onClose={() => !voidBusy && setVoidTarget(null)}
        title="Batalkan Batch Produksi"
        size="md"
      >
        {voidTarget && (
          <form onSubmit={submitVoid} className="space-y-4">
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
              <div className="font-semibold">
                {voidTarget.sku} — {voidTarget.productName}
              </div>
              <p className="mt-1 text-xs">
                Sisa stok sebanyak{" "}
                <strong className="tabular-nums">
                  {voidTarget.remainingQty.toLocaleString("id-ID")}{" "}
                  {voidTarget.unit}
                </strong>{" "}
                akan di-nolkan dan dicatat sebagai <code>production_void</code>.
                Batch yang terikat transfer pending/in-transit tidak bisa
                dibatalkan.
              </p>
            </div>

            <div>
              <label
                htmlFor="void-batch-reason"
                className="mb-1 block text-xs font-semibold"
                style={{ color: "var(--muted)" }}
              >
                Alasan Pembatalan (opsional)
              </label>
              <input
                id="void-batch-reason"
                type="text"
                maxLength={500}
                className="input h-10"
                placeholder="Misal: duplikat input produksi"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
              />
            </div>

            <div
              className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
              style={{ borderColor: "var(--border)" }}
            >
              <button
                type="button"
                className="btn-outline"
                disabled={voidBusy}
                onClick={() => setVoidTarget(null)}
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn-primary bg-red-700 hover:bg-red-800"
                disabled={voidBusy}
              >
                {voidBusy ? "Membatalkan..." : "Ya, Batalkan Batch"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
