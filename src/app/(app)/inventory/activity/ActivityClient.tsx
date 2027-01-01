"use client";

import { useMemo, useState } from "react";
import { Download, History, RefreshCw, Search, X } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay } from "@/lib/date";
import { sanitizeDownloadFilename } from "@/lib/exportSecurity";
import type { CachedLocationRow } from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import { loadInventoryActivityAction } from "./actions";
import {
  buildActivityCsv,
  getMovementLabel,
  INV_MOVEMENT_TYPES,
  isInboundMovement,
  type ActivityRow,
} from "./activityUtils";

export function ActivityClient({
  locations,
  initialRows,
  initialHasMore,
  initialError,
}: {
  locations: CachedLocationRow[];
  initialRows: ActivityRow[];
  initialHasMore: boolean;
  initialError: string | null;
}) {
  const [dateKey, setDateKey] = useState("");
  const [locationId, setLocationId] = useState("");
  const [movementType, setMovementType] = useState("");
  const [search, setSearch] = useState("");

  const [rows, setRows] = useState<ActivityRow[]>(initialRows);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.sku.toLowerCase().includes(q) ||
        r.product_name.toLowerCase().includes(q) ||
        (r.notes ?? "").toLowerCase().includes(q) ||
        (r.actor_name ?? "").toLowerCase().includes(q),
    );
  }, [rows, search]);

  async function fetchPage(
    nextPage: number,
    append: boolean,
    overrides?: { dateKey?: string; locationId?: string; movementType?: string },
  ) {
    const d = overrides?.dateKey ?? dateKey;
    const l = overrides?.locationId ?? locationId;
    const m = overrides?.movementType ?? movementType;

    setLoading(true);
    setError(null);
    const res = await loadInventoryActivityAction({
      dateKey: d || null,
      locationId: l || null,
      movementType: m || null,
      page: nextPage,
    });
    setLoading(false);

    if (res.error) {
      setError(res.error);
      toast(res.error, "error");
      return;
    }

    setRows((prev) => (append ? [...prev, ...res.rows] : res.rows));
    setPage(nextPage);
    setHasMore(res.hasMore);
  }

  function handleReset() {
    setDateKey("");
    setLocationId("");
    setMovementType("");
    setSearch("");
    void fetchPage(0, false, { dateKey: "", locationId: "", movementType: "" });
  }

  function handleExportCsv() {
    if (filtered.length === 0) return;
    const csv = buildActivityCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = sanitizeDownloadFilename(
      `log-aktivitas-stok-${dateKey || "terbaru"}`,
      "log-aktivitas-stok",
      ".csv",
    );
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast(`Berhasil mengekspor ${filtered.length} baris log ke CSV.`, "success");
  }

  const hasFilter = Boolean(dateKey || locationId || movementType || search);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Log Aktivitas Stok
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Audit seluruh mutasi stok masuk, keluar, penjualan, disposal,
            transfer, dan opname.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-outline h-9 text-xs sm:text-sm"
            disabled={loading}
            onClick={() => void fetchPage(0, false)}
          >
            <RefreshCw
              size={14}
              className={loading ? "motion-safe:animate-spin" : ""}
              aria-hidden="true"
            />
            Segarkan
          </button>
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
      </div>

      <div className="card p-3 sm:p-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="act-date" className="label">
              Tanggal (WIB)
            </label>
            <input
              id="act-date"
              type="date"
              className="input mt-1 h-9"
              value={dateKey}
              onChange={(e) => {
                const next = e.target.value;
                setDateKey(next);
                void fetchPage(0, false, { dateKey: next });
              }}
            />
          </div>

          <div>
            <label htmlFor="act-location" className="label">
              Lokasi
            </label>
            <select
              id="act-location"
              className="input mt-1 h-9"
              value={locationId}
              onChange={(e) => {
                const next = e.target.value;
                setLocationId(next);
                void fetchPage(0, false, { locationId: next });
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

          <div>
            <label htmlFor="act-type" className="label">
              Jenis Mutasi
            </label>
            <select
              id="act-type"
              className="input mt-1 h-9"
              value={movementType}
              onChange={(e) => {
                const next = e.target.value;
                setMovementType(next);
                void fetchPage(0, false, { movementType: next });
              }}
            >
              <option value="">Semua Jenis</option>
              {INV_MOVEMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {getMovementLabel(t)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="act-search" className="label">
              Cari di Hasil
            </label>
            <div className="relative mt-1 flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="act-search"
                  type="search"
                  className={cn("input h-9 pl-8", search && "pr-8")}
                  placeholder="Produk, catatan, petugas..."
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
              {hasFilter && (
                <button
                  type="button"
                  className="btn-ghost h-9 px-2 text-xs shrink-0"
                  onClick={handleReset}
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {error ? (
        <ErrorState title="Gagal memuat log aktivitas" message={error} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={History}
          title="Belum ada aktivitas stok"
          description="Tidak ada mutasi stok yang cocok dengan filter saat ini."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:hidden">
            {filtered.map((row) => {
              const inbound = isInboundMovement(row.movement_type);
              return (
                <div key={row.id} className="card p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">
                        {row.product_name}
                      </div>
                      <div style={{ color: "var(--muted)" }}>
                        {isoToWIBDisplay(row.occurred_at)} · {row.location_label}
                      </div>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-0.5 font-bold tabular-nums",
                        inbound
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                          : "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300",
                      )}
                    >
                      {inbound ? "+" : "-"}
                      {row.quantity} {row.unit}
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-50/90 px-3 py-2 space-y-0.5 dark:bg-slate-800/45">
                    <div className="flex justify-between gap-2">
                      <strong>{getMovementLabel(row.movement_type)}</strong>
                      <span style={{ color: "var(--muted)" }}>
                        {row.actor_name ?? "-"}
                      </span>
                    </div>
                    {row.notes && (
                      <div style={{ color: "var(--muted)" }}>{row.notes}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden lg:block card overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Waktu (WIB)</th>
                  <th>Jenis</th>
                  <th>Produk</th>
                  <th>Lokasi</th>
                  <th className="text-right">Qty</th>
                  <th>Petugas</th>
                  <th>Catatan</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const inbound = isInboundMovement(row.movement_type);
                  return (
                    <tr key={row.id} className="tabular-nums">
                      <td className="whitespace-nowrap text-xs">
                        {isoToWIBDisplay(row.occurred_at)}
                      </td>
                      <td className="whitespace-nowrap text-xs font-medium">
                        {getMovementLabel(row.movement_type)}
                      </td>
                      <td>
                        <div className="font-medium">{row.product_name}</div>
                        <div
                          className="text-xs"
                          style={{ color: "var(--muted)" }}
                        >
                          {row.sku}
                        </div>
                      </td>
                      <td className="text-xs">{row.location_label}</td>
                      <td
                        className={cn(
                          "text-right font-bold whitespace-nowrap",
                          inbound
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-red-600 dark:text-red-400",
                        )}
                      >
                        {inbound ? "+" : "-"}
                        {row.quantity} {row.unit}
                      </td>
                      <td
                        className="text-xs whitespace-nowrap"
                        style={{ color: "var(--muted)" }}
                      >
                        {row.actor_name ?? "-"}
                      </td>
                      <td
                        className="text-xs max-w-[260px] truncate"
                        style={{ color: "var(--muted)" }}
                        title={row.notes ?? undefined}
                      >
                        {row.notes ?? "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {hasMore && (
            <div className="flex justify-center">
              <button
                type="button"
                className="btn-outline h-9 text-xs"
                disabled={loading}
                onClick={() => void fetchPage(page + 1, true)}
              >
                {loading ? "Memuat..." : "Muat Lebih Banyak"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
