"use client";

import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  FileBarChart,
  RefreshCw,
  Share2,
} from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { toast } from "@/components/Toast";
import { addDaysToDateKey } from "@/lib/date";
import type { CachedLocationRow } from "@/lib/mastersCache";
import { loadEodReportAction } from "./actions";
import {
  buildEodWhatsAppText,
  DISPOSAL_LABEL,
  formatEodDateLong,
  type EodDisposalCategory,
  type EodReportData,
  type EodTransferLine,
} from "./eodUtils";

export function EodClient({
  isAdmin,
  defaultOutletId,
  initialDateKey,
  outlets,
  productSortEntries,
  initialReport,
  initialTransfers,
  initialError,
}: {
  isAdmin: boolean;
  defaultOutletId: string;
  initialDateKey: string;
  outlets: CachedLocationRow[];
  productSortEntries: Array<[string, number]>;
  initialReport: EodReportData;
  initialTransfers: EodTransferLine[];
  initialError: string | null;
}) {
  const [outletId, setOutletId] = useState(defaultOutletId);
  const [dateKey, setDateKey] = useState(initialDateKey);
  const [includeTransfers, setIncludeTransfers] = useState(true);
  const [report, setReport] = useState<EodReportData>(initialReport);
  const [transfers, setTransfers] = useState<EodTransferLine[]>(initialTransfers);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const productSortMap = useMemo(
    () => new Map<string, number>(productSortEntries),
    [productSortEntries],
  );

  const selectedOutletName =
    outlets.find((o) => o.id === outletId)?.name ?? "Outlet";

  const waText = useMemo(
    () =>
      buildEodWhatsAppText({
        outletName: selectedOutletName,
        dateKey,
        report,
        transfers,
        includeTransfers,
        productSortMap,
      }),
    [selectedOutletName, dateKey, report, transfers, includeTransfers, productSortMap],
  );

  async function refresh(nextOutletId: string, nextDateKey: string) {
    if (!nextOutletId || !nextDateKey) return;
    setLoading(true);
    setError(null);
    const res = await loadEodReportAction(nextOutletId, nextDateKey);
    setLoading(false);
    if (res.error) {
      setError(res.error);
      toast(res.error, "error");
      return;
    }
    setReport(res.report);
    setTransfers(res.transfers);
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(waText);
      toast("Teks laporan EOD disalin ke clipboard.", "success");
    } catch {
      toast("Gagal menyalin otomatis. Salin manual dari kotak preview.", "error");
    }
  }

  function handleShareWa() {
    const url = `https://wa.me/?text=${encodeURIComponent(waText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  if (outlets.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Laporan EOD / WhatsApp
        </h1>
        <EmptyState
          icon={FileBarChart}
          title="Belum ada outlet retail"
          description="Pastikan akun Anda terhubung ke outlet retail aktif untuk membuat laporan EOD."
        />
      </div>
    );
  }

  const disposalEntries = Object.entries(report.disposal ?? {}).filter(
    ([, items]) => Array.isArray(items) && items.length > 0,
  ) as Array<[EodDisposalCategory, NonNullable<EodReportData["disposal"][EodDisposalCategory]>]>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Laporan EOD / WhatsApp
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Rekap harian terjual, stok akhir per batch, disposal, dan transfer
            siap kirim ke grup WhatsApp.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-outline h-9 text-xs sm:text-sm"
            onClick={() => void handleCopy()}
          >
            <Copy size={15} aria-hidden="true" />
            Salin Laporan
          </button>
          <button
            type="button"
            className="btn-primary h-9 text-xs sm:text-sm"
            onClick={handleShareWa}
          >
            <Share2 size={15} aria-hidden="true" />
            Bagikan ke WhatsApp
          </button>
        </div>
      </div>

      <div className="card p-3 sm:p-4">
        <div className="flex flex-wrap items-end gap-3">
          {isAdmin ? (
            <div className="w-full sm:w-56">
              <label htmlFor="eod-outlet" className="label">
                Outlet
              </label>
              <select
                id="eod-outlet"
                className="input mt-1 h-9"
                value={outletId}
                onChange={(e) => {
                  const next = e.target.value;
                  setOutletId(next);
                  void refresh(next, dateKey);
                }}
              >
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.code ? `${o.code} · ${o.name}` : o.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <span className="label">Outlet</span>
              <div className="mt-1 flex h-9 items-center rounded-xl bg-slate-50/90 px-3 text-sm font-medium dark:bg-slate-800/45">
                {selectedOutletName}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="eod-date" className="label">
              Tanggal (WIB)
            </label>
            <div className="mt-1 flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Hari sebelumnya"
                className="btn-outline h-9 w-9 p-0 shrink-0"
                disabled={loading}
                onClick={() => {
                  const next = addDaysToDateKey(dateKey, -1);
                  setDateKey(next);
                  void refresh(outletId, next);
                }}
              >
                <ChevronLeft size={15} aria-hidden="true" />
              </button>
              <input
                id="eod-date"
                type="date"
                className="input h-9 w-40 sm:w-44"
                value={dateKey}
                onChange={(e) => {
                  const next = e.target.value;
                  if (!next) return;
                  setDateKey(next);
                  void refresh(outletId, next);
                }}
              />
              <button
                type="button"
                aria-label="Hari berikutnya"
                className="btn-outline h-9 w-9 p-0 shrink-0"
                disabled={loading}
                onClick={() => {
                  const next = addDaysToDateKey(dateKey, 1);
                  setDateKey(next);
                  void refresh(outletId, next);
                }}
              >
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>

          <button
            type="button"
            className="btn-outline h-9 text-xs"
            disabled={loading}
            onClick={() => void refresh(outletId, dateKey)}
          >
            <RefreshCw
              size={14}
              className={loading ? "motion-safe:animate-spin" : ""}
              aria-hidden="true"
            />
            {loading ? "Memuat..." : "Muat Ulang"}
          </button>

          <label
            htmlFor="eod-include-transfer"
            className="inline-flex cursor-pointer items-center gap-2 text-xs pb-2"
            style={{ color: "var(--muted)" }}
          >
            <input
              id="eod-include-transfer"
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 accent-red-700"
              checked={includeTransfers}
              onChange={(e) => setIncludeTransfers(e.target.checked)}
            />
            Sertakan transfer hari ini ({transfers.length})
          </label>
        </div>
      </div>

      {error && <ErrorState title="Gagal memuat laporan EOD" message={error} />}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <div className="space-y-3">
          <section className="card p-4 space-y-2.5">
            <h2 className="text-sm font-bold">
              Penjualan — {formatEodDateLong(dateKey)}
            </h2>
            {report.sold.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Belum ada penjualan stok pada tanggal ini.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs tabular-nums">
                {report.sold.map((it) => (
                  <li
                    key={it.product_id}
                    className="flex justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 dark:bg-slate-800/45"
                  >
                    <span className="font-medium">{it.name}</span>
                    <strong>
                      {it.quantity.toLocaleString("id-ID")} {it.unit}
                    </strong>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-4 space-y-2.5">
            <h2 className="text-sm font-bold">Stok Akhir per Batch</h2>
            {report.stock_now.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Stok kosong.
              </p>
            ) : (
              <div className="space-y-2 text-xs tabular-nums">
                {report.stock_now.map((it) => (
                  <div
                    key={it.product_id}
                    className="rounded-xl bg-slate-50/90 px-3 py-2 space-y-1 dark:bg-slate-800/45"
                  >
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-sm">{it.name}</span>
                      <strong className="text-sm">
                        {it.total.toLocaleString("id-ID")} {it.unit}
                      </strong>
                    </div>
                    <div
                      className="space-y-0.5 pl-2"
                      style={{ color: "var(--muted)" }}
                    >
                      {it.batches.map((b, idx) => (
                        <div key={`${it.product_id}-${b.date}-${idx}`}>
                          {formatEodDateLong(b.date)} :{" "}
                          {b.qty.toLocaleString("id-ID")} {it.unit}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {disposalEntries.length > 0 && (
            <section className="card p-4 space-y-2.5">
              <h2 className="text-sm font-bold">Disposal Hari Ini</h2>
              <div className="space-y-2 text-xs tabular-nums">
                {disposalEntries.map(([cat, items]) => (
                  <div
                    key={cat}
                    className="rounded-xl bg-slate-50/90 px-3 py-2 space-y-1 dark:bg-slate-800/45"
                  >
                    <div className="font-semibold text-red-600 dark:text-red-400">
                      {DISPOSAL_LABEL[cat] ?? cat}
                    </div>
                    {items.map((it) => (
                      <div
                        key={`${cat}-${it.product_id}`}
                        className="flex justify-between gap-2"
                      >
                        <span>{it.name}</span>
                        <strong>
                          {it.quantity.toLocaleString("id-ID")} {it.unit}
                        </strong>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <section className="card p-4 space-y-2.5 lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold">Preview Teks WhatsApp</h2>
            <button
              type="button"
              className="btn-ghost h-8 px-2 text-xs"
              onClick={() => void handleCopy()}
            >
              <Copy size={13} aria-hidden="true" />
              Salin
            </button>
          </div>
          <pre className="rounded-xl bg-slate-50/90 p-3.5 text-xs font-mono leading-relaxed whitespace-pre-wrap break-words dark:bg-slate-800/45">
            {waText}
          </pre>
        </section>
      </div>
    </div>
  );
}
