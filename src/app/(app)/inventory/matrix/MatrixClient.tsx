"use client";

import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  Table as TableIcon,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/Toast";
import { addDaysToDateKey, isoToWIBDisplay } from "@/lib/date";
import { sanitizeDownloadFilename } from "@/lib/exportSecurity";
import type {
  CachedInvCategoryRow,
  CachedLocationRow,
} from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import {
  loadInventoryMatrixAction,
  loadMatrixCellDrilldownAction,
} from "./actions";
import {
  buildMatrixCsv,
  computeMatrixTotals,
  MATRIX_KIND_LABELS,
  MOVEMENT_TYPE_LABELS,
  type InvMatrixRow,
  type MatrixCellKind,
  type MatrixDrilldownItem,
} from "./matrixUtils";

function DrilldownCell({
  value,
  onClick,
  toneClass,
}: {
  value: number;
  onClick: () => void;
  toneClass?: string;
}) {
  if (value === 0) {
    return (
      <span className="tabular-nums" style={{ color: "var(--muted)" }}>
        -
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-lg px-1.5 py-0.5 font-semibold tabular-nums underline-offset-2 hover:bg-[var(--hover)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
        toneClass ?? "text-[color:var(--fg)]",
      )}
    >
      {value.toLocaleString("id-ID")}
    </button>
  );
}

export function MatrixClient({
  isAdmin,
  defaultLocationId,
  todayWibKey,
  locations,
  categories,
  productCategoryEntries,
  initialRows,
  initialError,
}: {
  isAdmin: boolean;
  defaultLocationId: string;
  todayWibKey: string;
  locations: CachedLocationRow[];
  categories: CachedInvCategoryRow[];
  productCategoryEntries: Array<[string, string | null]>;
  initialRows: InvMatrixRow[];
  initialError: string | null;
}) {
  const [dateKey, setDateKey] = useState(todayWibKey);
  const [locationId, setLocationId] = useState(defaultLocationId);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<InvMatrixRow[]>(initialRows);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  // Drilldown state
  const [drillTarget, setDrillTarget] = useState<{
    row: InvMatrixRow;
    kind: MatrixCellKind;
  } | null>(null);
  const [drillItems, setDrillItems] = useState<MatrixDrilldownItem[]>([]);
  const [drillLoading, setDrillLoading] = useState(false);

  const productCategoryMap = useMemo(
    () => new Map<string, string | null>(productCategoryEntries),
    [productCategoryEntries],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (categoryFilter) {
        const catId = productCategoryMap.get(r.product_id) ?? null;
        if (catId !== categoryFilter) return false;
      }
      if (!q) return true;
      return (
        r.sku.toLowerCase().includes(q) ||
        r.product_name.toLowerCase().includes(q) ||
        r.location_name.toLowerCase().includes(q)
      );
    });
  }, [rows, categoryFilter, search, productCategoryMap]);

  const totals = useMemo(() => computeMatrixTotals(filtered), [filtered]);

  async function refreshMatrix(nextDate: string, nextLocation: string) {
    if (!nextDate) return;
    setLoading(true);
    setError(null);
    const res = await loadInventoryMatrixAction(nextDate, nextLocation || null);
    setLoading(false);
    if (res.error) {
      setError(res.error);
      toast(res.error, "error");
      return;
    }
    setRows(res.rows);
  }

  async function openDrilldown(row: InvMatrixRow, kind: MatrixCellKind) {
    setDrillTarget({ row, kind });
    setDrillItems([]);
    setDrillLoading(true);
    const res = await loadMatrixCellDrilldownAction(
      row.product_id,
      row.location_id,
      dateKey,
      kind,
    );
    setDrillLoading(false);
    if (res.error) {
      toast(res.error, "error");
      return;
    }
    setDrillItems(res.items);
  }

  function handleExportCsv() {
    if (filtered.length === 0) return;
    const csv = buildMatrixCsv(filtered, dateKey);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const locName = locationId
      ? (locations.find((l) => l.id === locationId)?.code ?? "lokasi")
      : "semua";
    a.href = url;
    a.download = sanitizeDownloadFilename(
      `matriks-stok-${dateKey}-${locName.toLowerCase()}`,
      "matriks-stok",
      ".csv",
    );
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast(`Berhasil mengekspor ${filtered.length} baris matriks ke CSV.`, "success");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Matriks Stok Harian
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Klik angka operasional untuk melihat rincian mutasi stok per produk
            dan lokasi.
          </p>
        </div>
        <button
          type="button"
          className="btn-outline h-9 text-xs sm:text-sm"
          disabled={filtered.length === 0}
          onClick={handleExportCsv}
        >
          <Download size={15} aria-hidden="true" />
          Export CSV
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-3 sm:p-4">
          <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            Total Awal
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold tabular-nums">
            {totals.opening.toLocaleString("id-ID")}
          </div>
        </div>
        <div className="card p-3 sm:p-4">
          <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            Total Masuk
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {totals.inbound.toLocaleString("id-ID")}
          </div>
        </div>
        <div className="card p-3 sm:p-4">
          <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            Total Terjual
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold tabular-nums">
            {totals.sold.toLocaleString("id-ID")}
          </div>
        </div>
        <div className="card p-3 sm:p-4">
          <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            Total Akhir
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold tabular-nums">
            {totals.closing.toLocaleString("id-ID")}
          </div>
        </div>
      </div>

      <div className="card p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              aria-label="Hari sebelumnya"
              className="btn-outline h-9 w-9 p-0"
              onClick={() => {
                const next = addDaysToDateKey(dateKey, -1);
                setDateKey(next);
                void refreshMatrix(next, locationId);
              }}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <label htmlFor="matrix-date" className="sr-only">
              Tanggal matriks (WIB)
            </label>
            <input
              id="matrix-date"
              type="date"
              className="input h-9 w-40"
              value={dateKey}
              onChange={(e) => {
                const next = e.target.value;
                setDateKey(next);
                void refreshMatrix(next, locationId);
              }}
            />
            <button
              type="button"
              aria-label="Hari berikutnya"
              className="btn-outline h-9 w-9 p-0"
              onClick={() => {
                const next = addDaysToDateKey(dateKey, 1);
                setDateKey(next);
                void refreshMatrix(next, locationId);
              }}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            className="btn-outline h-9 text-xs"
            onClick={() => {
              setDateKey(todayWibKey);
              void refreshMatrix(todayWibKey, locationId);
            }}
          >
            Hari Ini
          </button>
          <button
            type="button"
            className="btn-outline h-9 text-xs"
            disabled={loading}
            onClick={() => void refreshMatrix(dateKey, locationId)}
          >
            <RefreshCw
              size={14}
              className={loading ? "motion-safe:animate-spin" : ""}
              aria-hidden="true"
            />
            Segarkan
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {isAdmin ? (
            <div>
              <label htmlFor="matrix-location" className="sr-only">
                Filter lokasi
              </label>
              <select
                id="matrix-location"
                className="input h-9"
                value={locationId}
                onChange={(e) => {
                  const next = e.target.value;
                  setLocationId(next);
                  void refreshMatrix(dateKey, next);
                }}
              >
                <option value="">Semua Lokasi</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.code ? `${loc.code} · ${loc.name}` : loc.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex h-9 items-center rounded-xl bg-slate-50/90 px-3 text-xs font-medium dark:bg-slate-800/45">
              Lokasi:{" "}
              <strong className="ml-1 truncate">
                {locations.find((l) => l.id === locationId)?.name ?? "-"}
              </strong>
            </div>
          )}

          <div>
            <label htmlFor="matrix-category" className="sr-only">
              Filter kategori
            </label>
            <select
              id="matrix-category"
              className="input h-9"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">Semua Kategori</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <label htmlFor="matrix-search" className="sr-only">
              Cari produk
            </label>
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            <input
              id="matrix-search"
              type="search"
              className={cn("input h-9 pl-8", search && "pr-8")}
              placeholder="Cari SKU atau nama produk..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={() => setSearch("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-[var(--hover)] dark:text-slate-400"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {error ? (
        <ErrorState title="Gagal memuat matriks stok" message={error} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={TableIcon}
          title="Belum ada pergerakan stok"
          description="Tidak ada data stok atau mutasi pada tanggal dan filter yang dipilih."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:hidden">
            {filtered.map((row) => {
              const inbound = row.produced_in + row.entered_in + row.adjustment_in;
              const disposal =
                row.expired_out +
                row.damage_out +
                row.compliment_out +
                row.tester_out;
              return (
                <div
                  key={`${row.location_id}-${row.product_id}`}
                  className="card p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">
                        {row.product_name}
                      </div>
                      <div style={{ color: "var(--muted)" }}>
                        {row.sku} · {row.location_name}
                      </div>
                    </div>
                    <span className="font-bold text-sm tabular-nums shrink-0">
                      {row.closing} {row.unit}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-50/90 p-2.5 text-center tabular-nums dark:bg-slate-800/45">
                    <div>
                      <div style={{ color: "var(--muted)" }}>Awal</div>
                      <strong>{row.opening}</strong>
                    </div>
                    <div>
                      <div style={{ color: "var(--muted)" }}>Masuk</div>
                      <DrilldownCell
                        value={inbound}
                        toneClass="text-emerald-700 dark:text-emerald-300"
                        onClick={() => void openDrilldown(row, "in")}
                      />
                    </div>
                    <div>
                      <div style={{ color: "var(--muted)" }}>Terjual</div>
                      <DrilldownCell
                        value={row.sold}
                        onClick={() => void openDrilldown(row, "sold")}
                      />
                    </div>
                    <div>
                      <div style={{ color: "var(--muted)" }}>T.In</div>
                      <DrilldownCell
                        value={row.transfer_in}
                        onClick={() => void openDrilldown(row, "transfer_in")}
                      />
                    </div>
                    <div>
                      <div style={{ color: "var(--muted)" }}>T.Out</div>
                      <DrilldownCell
                        value={row.transfer_out}
                        onClick={() => void openDrilldown(row, "transfer_out")}
                      />
                    </div>
                    <div>
                      <div style={{ color: "var(--muted)" }}>Disposal</div>
                      <DrilldownCell
                        value={disposal}
                        toneClass="text-red-600 dark:text-red-400"
                        onClick={() => void openDrilldown(row, "disposal")}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden lg:block card overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Produk</th>
                  <th>Lokasi</th>
                  <th className="text-right">Awal</th>
                  <th className="text-right">Masuk</th>
                  <th className="text-right">T.In</th>
                  <th className="text-right">T.Out</th>
                  <th className="text-right">Susut</th>
                  <th className="text-right">Terjual</th>
                  <th className="text-right">Disposal</th>
                  <th className="text-right">Kor(-)</th>
                  <th className="text-right">Akhir</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const inbound =
                    row.produced_in + row.entered_in + row.adjustment_in;
                  const disposal =
                    row.expired_out +
                    row.damage_out +
                    row.compliment_out +
                    row.tester_out;
                  return (
                    <tr
                      key={`${row.location_id}-${row.product_id}`}
                      className="tabular-nums"
                    >
                      <td>
                        <div className="font-medium">{row.product_name}</div>
                        <div
                          className="text-xs"
                          style={{ color: "var(--muted)" }}
                        >
                          {row.sku} · {row.unit}
                        </div>
                      </td>
                      <td className="text-xs">
                        {row.location_code
                          ? `${row.location_code} · ${row.location_name}`
                          : row.location_name}
                      </td>
                      <td className="text-right">{row.opening}</td>
                      <td className="text-right">
                        <DrilldownCell
                          value={inbound}
                          toneClass="text-emerald-700 dark:text-emerald-300"
                          onClick={() => void openDrilldown(row, "in")}
                        />
                      </td>
                      <td className="text-right">
                        <DrilldownCell
                          value={row.transfer_in}
                          onClick={() => void openDrilldown(row, "transfer_in")}
                        />
                      </td>
                      <td className="text-right">
                        <DrilldownCell
                          value={row.transfer_out}
                          onClick={() => void openDrilldown(row, "transfer_out")}
                        />
                      </td>
                      <td className="text-right">
                        <DrilldownCell
                          value={row.transfer_loss}
                          toneClass="text-amber-700 dark:text-amber-300"
                          onClick={() => void openDrilldown(row, "transfer_loss")}
                        />
                      </td>
                      <td className="text-right">
                        <DrilldownCell
                          value={row.sold}
                          onClick={() => void openDrilldown(row, "sold")}
                        />
                      </td>
                      <td className="text-right">
                        <DrilldownCell
                          value={disposal}
                          toneClass="text-red-600 dark:text-red-400"
                          onClick={() => void openDrilldown(row, "disposal")}
                        />
                      </td>
                      <td className="text-right">
                        <DrilldownCell
                          value={row.adjustment_out}
                          onClick={() => void openDrilldown(row, "adjustment_out")}
                        />
                      </td>
                      <td className="text-right font-bold">{row.closing}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        open={Boolean(drillTarget)}
        onClose={() => setDrillTarget(null)}
        title={
          drillTarget
            ? `${MATRIX_KIND_LABELS[drillTarget.kind]} — ${drillTarget.row.product_name}`
            : "Rincian Mutasi"
        }
        size="lg"
        closeOnBackdrop
      >
        {drillTarget && (
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50/90 px-3 py-2 text-xs dark:bg-slate-800/45">
              <strong>{drillTarget.row.location_name}</strong> · Tanggal{" "}
              <strong>{dateKey}</strong>
            </div>
            {drillLoading ? (
              <div
                className="py-6 text-center text-xs"
                style={{ color: "var(--muted)" }}
              >
                Memuat rincian mutasi...
              </div>
            ) : drillItems.length === 0 ? (
              <div
                className="py-6 text-center text-xs"
                style={{ color: "var(--muted)" }}
              >
                Tidak ada mutasi yang tercatat pada sel ini.
              </div>
            ) : (
              <div className="space-y-2">
                {drillItems.map((it) => (
                  <div
                    key={it.movement_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs dark:bg-slate-800/45"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold">
                        {MOVEMENT_TYPE_LABELS[it.movement_type] ?? it.movement_type}
                      </div>
                      <div style={{ color: "var(--muted)" }}>
                        {isoToWIBDisplay(it.occurred_at)} ·{" "}
                        {it.actor_name ?? "User"}
                        {it.notes ? ` · ${it.notes}` : ""}
                      </div>
                    </div>
                    <strong className="tabular-nums shrink-0">
                      {it.quantity} {drillTarget.row.unit}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
