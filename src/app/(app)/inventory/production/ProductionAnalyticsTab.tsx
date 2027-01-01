"use client";

import { useMemo, useState } from "react";
import { BarChart3, RotateCw, ShieldAlert } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { daysAgoWIBKey, startOfMonthWIBKey, todayWIBKey } from "@/lib/date";
import type { CachedLocationRow } from "@/lib/mastersCache";
import { cn, formatIDR } from "@/lib/utils";
import type {
  PlanVsActualActuals,
  QuickWinsAnalyticsReport,
  WasteValuationReport,
} from "./actions";
import { computePlanVsActualRows } from "./productionAnalytics";
import type { ForecastProductRow } from "./productionForecast";

const WASTE_CATEGORY_LABEL: Record<string, string> = {
  expired_out: "Expired / Kedaluwarsa",
  damage_out: "Rusak / Hama / Cacat",
  transfer_loss: "Susut Pengiriman",
  adjustment_out: "Penyesuaian / Selisih",
};

export function ProductionAnalyticsTab({
  isAdmin,
  locations,
  planRows,
  finalQtyByProductId,
  actuals,
  actualsLoading,
  onReloadActuals,
  wasteReport,
  quickWinsReport,
  wasteLoading,
  wasteError,
  onLoadWaste,
}: {
  isAdmin: boolean;
  locations: CachedLocationRow[];
  planRows: ForecastProductRow[];
  finalQtyByProductId: Record<string, number>;
  actuals: PlanVsActualActuals;
  actualsLoading: boolean;
  onReloadActuals: () => void;
  wasteReport: WasteValuationReport | null;
  quickWinsReport: QuickWinsAnalyticsReport | null;
  wasteLoading: boolean;
  wasteError: string | null;
  onLoadWaste: (fromDate: string, toDate: string, locationId: string) => void;
}) {
  const [fromDate, setFromDate] = useState(() => daysAgoWIBKey(6));
  const [toDate, setToDate] = useState(() => todayWIBKey());
  const [locationId, setLocationId] = useState("");

  const planVsActual = useMemo(
    () =>
      computePlanVsActualRows(
        planRows.map((r) => ({
          id: r.product.id,
          sku: r.product.sku,
          name: r.product.name,
          unit: r.product.unit,
          plannedQty:
            finalQtyByProductId[r.product.id] ?? r.recommendedProductionQty,
        })),
        actuals.producedByProduct,
        actuals.shippedOutByProduct,
        actuals.proStockByProduct,
      ),
    [planRows, finalQtyByProductId, actuals],
  );

  function applyPreset(preset: "7d" | "30d" | "month") {
    const end = todayWIBKey();
    const start =
      preset === "7d"
        ? daysAgoWIBKey(6)
        : preset === "30d"
          ? daysAgoWIBKey(29)
          : startOfMonthWIBKey();
    setFromDate(start);
    setToDate(end);
    onLoadWaste(start, end, locationId);
  }

  return (
    <div className="space-y-4">
      <section className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">
              Plan vs Actual Produksi ({actuals.date})
            </h2>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Bandingkan target rencana sesi aktif terhadap realisasi produksi
              PRO, pengiriman ke outlet, dan sisa mengendap di PRO.
            </p>
          </div>
          <button
            type="button"
            className="btn-outline h-8 px-2.5 text-xs"
            disabled={actualsLoading}
            onClick={onReloadActuals}
          >
            <RotateCw
              size={13}
              className={cn(actualsLoading && "motion-safe:animate-spin")}
              aria-hidden="true"
            />
            {actualsLoading ? "Memuat..." : "Segarkan"}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
            <div className="text-[11px] font-semibold uppercase" style={{ color: "var(--muted)" }}>
              Target Plan
            </div>
            <div className="mt-0.5 text-xl font-bold tabular-nums">
              {planVsActual.totals.planned.toLocaleString("id-ID")}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
            <div className="text-[11px] font-semibold uppercase" style={{ color: "var(--muted)" }}>
              Realisasi Produksi
            </div>
            <div className="mt-0.5 text-xl font-bold tabular-nums">
              {planVsActual.totals.produced.toLocaleString("id-ID")}{" "}
              <span className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                ({planVsActual.totals.fulfillmentPct}%)
              </span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
            <div className="text-[11px] font-semibold uppercase" style={{ color: "var(--muted)" }}>
              Terkirim ke Outlet
            </div>
            <div className="mt-0.5 text-xl font-bold tabular-nums">
              {planVsActual.totals.shipped.toLocaleString("id-ID")}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
            <div className="text-[11px] font-semibold uppercase" style={{ color: "var(--muted)" }}>
              Sisa di PRO
            </div>
            <div className="mt-0.5 text-xl font-bold tabular-nums">
              {planVsActual.totals.remainingPro.toLocaleString("id-ID")}
            </div>
          </div>
        </div>

        {planVsActual.rows.length === 0 ? (
          <EmptyState
            embedded
            icon={BarChart3}
            title="Belum ada data plan atau produksi hari ini"
            description="Catat produksi dapur atau hitung rencana produksi terlebih dahulu."
          />
        ) : (
          <>
            <div className="space-y-2 md:hidden">
              {planVsActual.rows.map((r) => (
                <div
                  key={r.productId}
                  className="rounded-xl bg-slate-50/90 p-3 text-xs space-y-1.5 dark:bg-slate-800/45"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {r.sku} — {r.productName}
                    </span>
                    <span
                      className={cn(
                        "font-bold tabular-nums",
                        r.fulfillmentPct >= 100
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-amber-700 dark:text-amber-300",
                      )}
                    >
                      {r.fulfillmentPct}%
                    </span>
                  </div>
                  <div
                    className="grid grid-cols-4 gap-1 text-center tabular-nums"
                    style={{ color: "var(--muted)" }}
                  >
                    <div>
                      <div>Plan</div>
                      <strong className="text-[color:var(--fg)]">{r.plannedQty}</strong>
                    </div>
                    <div>
                      <div>Prod</div>
                      <strong className="text-[color:var(--fg)]">{r.producedQty}</strong>
                    </div>
                    <div>
                      <div>Kirim</div>
                      <strong className="text-[color:var(--fg)]">{r.shippedQty}</strong>
                    </div>
                    <div>
                      <div>Sisa</div>
                      <strong className="text-[color:var(--fg)]">{r.remainingProQty}</strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Produk</th>
                    <th className="text-right">Plan</th>
                    <th className="text-right">Produksi</th>
                    <th className="text-right">Terkirim</th>
                    <th className="text-right">Sisa PRO</th>
                    <th className="text-right">Capaian</th>
                  </tr>
                </thead>
                <tbody>
                  {planVsActual.rows.map((r) => (
                    <tr key={r.productId} className="tabular-nums">
                      <td className="font-semibold">{r.sku}</td>
                      <td>{r.productName}</td>
                      <td className="text-right">{r.plannedQty}</td>
                      <td className="text-right font-semibold">{r.producedQty}</td>
                      <td className="text-right">{r.shippedQty}</td>
                      <td className="text-right">{r.remainingProQty}</td>
                      <td
                        className={cn(
                          "text-right font-bold",
                          r.fulfillmentPct >= 100
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-amber-700 dark:text-amber-300",
                        )}
                      >
                        {r.fulfillmentPct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {isAdmin && (
        <section className="card p-4 space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">
                Valuasi Kerugian Waste &amp; Loss (Rp)
              </h2>
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Berdasarkan HPP varian untuk expired, rusak/hama, susut
                pengiriman, dan selisih opname negatif.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                className="btn-outline h-8 px-2.5 text-xs"
                onClick={() => applyPreset("7d")}
              >
                7 Hari
              </button>
              <button
                type="button"
                className="btn-outline h-8 px-2.5 text-xs"
                onClick={() => applyPreset("30d")}
              >
                30 Hari
              </button>
              <button
                type="button"
                className="btn-outline h-8 px-2.5 text-xs"
                onClick={() => applyPreset("month")}
              >
                Bulan Ini
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label htmlFor="waste-from" className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>
                Dari
              </label>
              <input
                id="waste-from"
                type="date"
                className="input h-9"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="waste-to" className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>
                Sampai
              </label>
              <input
                id="waste-to"
                type="date"
                className="input h-9"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
            <div className="min-w-[180px] flex-1 sm:flex-none">
              <label htmlFor="waste-loc" className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>
                Lokasi
              </label>
              <select
                id="waste-loc"
                className="input h-9"
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
              >
                <option value="">Semua Lokasi</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.code ? `${loc.code} · ${loc.name}` : loc.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="btn-primary h-9 text-xs"
              disabled={wasteLoading}
              onClick={() => onLoadWaste(fromDate, toDate, locationId)}
            >
              {wasteLoading ? "Menghitung..." : "Tampilkan"}
            </button>
          </div>

          {wasteError ? (
            <ErrorState
              title="Gagal menghitung valuasi waste"
              message={wasteError}
              onRetry={() => onLoadWaste(fromDate, toDate, locationId)}
            />
          ) : !wasteReport ? (
            <EmptyState
              embedded
              icon={ShieldAlert}
              title="Belum dimuat"
              description="Pilih rentang tanggal lalu klik Tampilkan."
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
                  <div className="text-[11px] font-semibold uppercase" style={{ color: "var(--muted)" }}>
                    Total Kerugian (HPP)
                  </div>
                  <div className="mt-0.5 text-lg sm:text-xl font-bold tabular-nums text-red-600 dark:text-red-400">
                    {formatIDR(wasteReport.total_value)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
                  <div className="text-[11px] font-semibold uppercase" style={{ color: "var(--muted)" }}>
                    % dari Omset Online
                  </div>
                  <div className="mt-0.5 text-lg sm:text-xl font-bold tabular-nums">
                    {wasteReport.waste_pct_of_revenue.toFixed(2)}%
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
                  <div className="text-[11px] font-semibold uppercase" style={{ color: "var(--muted)" }}>
                    Total Unit Waste
                  </div>
                  <div className="mt-0.5 text-lg sm:text-xl font-bold tabular-nums">
                    {wasteReport.total_qty.toLocaleString("id-ID")}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
                  <div className="text-[11px] font-semibold uppercase" style={{ color: "var(--muted)" }}>
                    Omset Online Periode
                  </div>
                  <div className="mt-0.5 text-lg sm:text-xl font-bold tabular-nums">
                    {formatIDR(wasteReport.revenue_total)}
                  </div>
                </div>
              </div>

              {wasteReport.total_qty === 0 ? (
                <EmptyState
                  embedded
                  icon={ShieldAlert}
                  title="Tidak ada waste / loss di periode ini"
                  description="Belum ada catatan expired, rusak, susut kirim, atau selisih opname negatif."
                />
              ) : (
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <div className="rounded-xl bg-slate-50/90 p-3 space-y-2 dark:bg-slate-800/45">
                    <div className="text-xs font-semibold uppercase" style={{ color: "var(--muted)" }}>
                      Berdasarkan Kategori &amp; Outlet
                    </div>
                    <ul className="space-y-1.5 text-xs tabular-nums">
                      {wasteReport.by_category.map((c) => (
                        <li
                          key={c.movement_type}
                          className="flex items-center justify-between gap-2"
                        >
                          <span>
                            {WASTE_CATEGORY_LABEL[c.movement_type] ?? c.movement_type} ({c.qty} unit)
                          </span>
                          <strong>{formatIDR(c.value)}</strong>
                        </li>
                      ))}
                    </ul>
                    <div className="border-t pt-2 space-y-1.5 text-xs tabular-nums" style={{ borderColor: "var(--border)" }}>
                      {wasteReport.by_outlet.map((o) => (
                        <li
                          key={o.location_id}
                          className="flex list-none items-center justify-between gap-2"
                        >
                          <span>
                            {o.location_code ? `${o.location_code} · ${o.location_name}` : o.location_name} ({o.qty})
                          </span>
                          <strong>{formatIDR(o.value)}</strong>
                        </li>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50/90 p-3 space-y-2 dark:bg-slate-800/45">
                    <div className="text-xs font-semibold uppercase" style={{ color: "var(--muted)" }}>
                      Top Produk Waste Tertinggi
                    </div>
                    <ul className="space-y-1.5 text-xs tabular-nums">
                      {wasteReport.top_products.map((p) => (
                        <li
                          key={p.product_id}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            <strong>{p.sku}</strong> — {p.product_name} ({p.qty} {p.unit})
                          </span>
                          <strong className="shrink-0 text-red-600 dark:text-red-400">
                            {formatIDR(p.value)}
                          </strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {isAdmin && quickWinsReport && (
        <section className="card p-4 space-y-3.5">
          <div>
            <h2 className="text-base font-semibold">
              Analitik Operasional: Stockout, Clearance &amp; Ongkir
            </h2>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Mengikuti rentang tanggal &amp; filter lokasi yang dipilih di
              atas.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
              <div
                className="text-[11px] font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Stockout &amp; Jam Kosong
              </div>
              <div className="mt-0.5 text-lg sm:text-xl font-bold tabular-nums text-red-600 dark:text-red-400">
                {quickWinsReport.stockout.total_events.toLocaleString("id-ID")}x
              </div>
              <div
                className="mt-0.5 text-xs tabular-nums"
                style={{ color: "var(--muted)" }}
              >
                {quickWinsReport.stockout.total_lost_hours.toFixed(1)} jam ·{" "}
                {quickWinsReport.stockout.open_count} aktif
              </div>
            </div>

            <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
              <div
                className="text-[11px] font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Penjualan Clearance FEFO
              </div>
              <div className="mt-0.5 text-lg sm:text-xl font-bold tabular-nums">
                {quickWinsReport.sales_mix.clearance_qty.toLocaleString("id-ID")}{" "}
                <span className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                  unit
                </span>
              </div>
              <div
                className="mt-0.5 text-xs tabular-nums"
                style={{ color: "var(--muted)" }}
              >
                Rata-rata diskon{" "}
                {quickWinsReport.sales_mix.clearance_avg_discount.toFixed(1)}% ·{" "}
                {quickWinsReport.sales_mix.clearance_tx_count} trx
              </div>
            </div>

            <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
              <div
                className="text-[11px] font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Pre-Order Terisolasi
              </div>
              <div className="mt-0.5 text-lg sm:text-xl font-bold tabular-nums">
                {quickWinsReport.sales_mix.preorder_qty.toLocaleString("id-ID")}{" "}
                <span className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                  unit
                </span>
              </div>
              <div
                className="mt-0.5 text-xs tabular-nums"
                style={{ color: "var(--muted)" }}
              >
                {quickWinsReport.sales_mix.preorder_tx_count} order di luar
                baseline
              </div>
            </div>

            <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
              <div
                className="text-[11px] font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Ongkir Jasa Kirim
              </div>
              <div className="mt-0.5 text-lg sm:text-xl font-bold tabular-nums">
                {formatIDR(quickWinsReport.shipping.total_shipping_cost)}
              </div>
              <div
                className="mt-0.5 text-xs tabular-nums"
                style={{ color: "var(--muted)" }}
              >
                Ops {quickWinsReport.shipping.internal_ops_count}x · Jasa Kirim{" "}
                {quickWinsReport.shipping.third_party_count}x · Transit{" "}
                {quickWinsReport.shipping.avg_transit_hours.toFixed(1)}j
              </div>
            </div>
          </div>

          {quickWinsReport.stockout.top_items.length > 0 ? (
            <div className="rounded-xl bg-slate-50/90 p-3 space-y-2 dark:bg-slate-800/45">
              <div
                className="text-xs font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Top Outlet &amp; Produk Sering Stockout
              </div>
              <ul className="space-y-1.5 text-xs tabular-nums">
                {quickWinsReport.stockout.top_items.map((item) => (
                  <li
                    key={`${item.location_id}:${item.product_id}`}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="truncate">
                      <strong>
                        {item.location_code
                          ? `${item.location_code} · ${item.location_name}`
                          : item.location_name}
                      </strong>{" "}
                      — {item.sku} {item.product_name}
                    </span>
                    <span className="shrink-0 font-semibold text-red-600 dark:text-red-400">
                      {item.events_count}x · {item.lost_hours.toFixed(1)} jam
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <EmptyState
              embedded
              icon={BarChart3}
              title="Belum ada kejadian stockout di periode ini"
              description="Kejadian otomatis tercatat saat stok layak jual habis atau saat kasir melaporkan stok habis."
            />
          )}
        </section>
      )}
    </div>
  );
}
