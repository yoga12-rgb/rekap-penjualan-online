"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Boxes, Package, PackagePlus, Search, Tags, X } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { BackToTop } from "@/components/ui/BackToTop";
import { formatDateKeyID, isoToWIBDateKey } from "@/lib/date";
import type {
  CachedInvCategoryRow,
  CachedLocationRow,
} from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import {
  getBatchExpiryStatus,
  isLowStock,
  type InvStockSummaryRow,
} from "./inventoryData";

function StockKpiCard({
  label,
  value,
  subtext,
  valueClassName,
}: {
  label: string;
  value: string;
  subtext: string;
  valueClassName?: string;
}) {
  return (
    <div className="card min-w-0 p-3 sm:p-4">
      <div
        className="text-xs font-semibold uppercase tracking-wide"
        style={{ color: "var(--muted)" }}
      >
        {label}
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
    </div>
  );
}

function StockHealthIndicator({
  expiryStatus,
  low,
}: {
  expiryStatus: "expired" | "warning" | "ok" | "none";
  low: boolean;
}) {
  if (expiryStatus === "expired") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-red-700 dark:bg-red-950/50 dark:text-red-300">
        <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
        Kedaluwarsa
      </span>
    );
  }
  if (expiryStatus === "warning") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
        Segera Exp
      </span>
    );
  }
  if (low) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap text-amber-700 dark:text-amber-300">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
        Menipis
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap text-emerald-700 dark:text-emerald-300">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
      Aman
    </span>
  );
}

export function InventoryDashboardClient({
  isAdmin,
  myOutletId,
  locations,
  categories,
  activeProductsCount,
  stockRows,
  loadError,
}: {
  isAdmin: boolean;
  myOutletId: string | null;
  locations: CachedLocationRow[];
  categories: CachedInvCategoryRow[];
  activeProductsCount: number;
  stockRows: InvStockSummaryRow[];
  loadError: string | null;
}) {
  const [locationFilter, setLocationFilter] = useState(
    isAdmin ? "" : (myOutletId ?? ""),
  );
  const [categoryFilter, setCategoryFilter] = useState("");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stockRows.filter((row) => {
      if (locationFilter && row.location_id !== locationFilter) return false;
      if (categoryFilter && row.category_id !== categoryFilter) return false;
      if (!q) return true;
      return (
        row.sku.toLowerCase().includes(q) ||
        row.product_name.toLowerCase().includes(q) ||
        row.location_name.toLowerCase().includes(q)
      );
    });
  }, [stockRows, locationFilter, categoryFilter, query]);

  const stats = useMemo(() => {
    let totalUnits = 0;
    let totalBatches = 0;
    let alertCount = 0;
    for (const row of filtered) {
      totalUnits += row.total_qty;
      totalBatches += row.active_batches;
      const exp = getBatchExpiryStatus(
        row.nearest_expiry,
        row.expiry_warning_hours,
      );
      if (exp === "expired" || exp === "warning" || isLowStock(row.total_qty, row.min_stock)) {
        alertCount += 1;
      }
    }
    return { totalUnits, totalBatches, alertCount };
  }, [filtered]);

  const hasFilters = Boolean((isAdmin && locationFilter) || categoryFilter || query);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Stok &amp; Produksi
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Ringkasan stok aktif per batch, masa simpan, dan fondasi master
            inventori outlet.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton />
          {isAdmin && (
            <Link href="/inventory/initial-stock" className="btn-primary">
              <PackagePlus size={16} aria-hidden="true" />
              Stok Awal
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StockKpiCard
          label="Total Stok Aktif"
          value={stats.totalUnits.toLocaleString("id-ID")}
          subtext="unit tersisa di batch aktif"
        />
        <StockKpiCard
          label="Batch Aktif"
          value={stats.totalBatches.toLocaleString("id-ID")}
          subtext={`${filtered.length.toLocaleString("id-ID")} baris produk/lokasi`}
        />
        <StockKpiCard
          label="Perlu Perhatian"
          value={stats.alertCount.toLocaleString("id-ID")}
          subtext="expired, mendekati exp, atau menipis"
          valueClassName={
            stats.alertCount > 0 ? "text-red-600 dark:text-red-400" : undefined
          }
        />
        <StockKpiCard
          label="Master Aktif"
          value={activeProductsCount.toLocaleString("id-ID")}
          subtext={`produk · ${locations.length.toLocaleString("id-ID")} lokasi`}
        />
      </div>

      {isAdmin && (
        <div className="flex flex-wrap gap-2">
          <Link href="/inventory/master/categories" className="btn-outline h-9 text-xs sm:text-sm">
            <Tags size={15} aria-hidden="true" />
            Kategori Stok ({categories.length})
          </Link>
          <Link href="/inventory/master/products" className="btn-outline h-9 text-xs sm:text-sm">
            <Package size={15} aria-hidden="true" />
            Produk Stok ({activeProductsCount})
          </Link>
        </div>
      )}

      {loadError ? (
        <ErrorState title="Gagal memuat stok aktif" message={loadError} />
      ) : (
        <>
          <div className="card p-3 sm:p-3.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="relative min-w-0">
                <label htmlFor="inv-dash-search" className="sr-only">
                  Cari SKU atau nama produk
                </label>
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="inv-dash-search"
                  type="search"
                  className={cn("input h-10 sm:h-9 pl-9", query && "pr-9")}
                  placeholder="Cari SKU, produk, atau lokasi..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Hapus pencarian"
                    onClick={() => setQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-[var(--hover)] dark:text-slate-400"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                )}
              </div>

              {isAdmin ? (
                <div className="min-w-0">
                  <label htmlFor="inv-dash-location" className="sr-only">
                    Filter lokasi
                  </label>
                  <select
                    id="inv-dash-location"
                    className="input h-10 sm:h-9"
                    value={locationFilter}
                    onChange={(e) => setLocationFilter(e.target.value)}
                  >
                    <option value="">Semua Lokasi</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.location_type === "central_kitchen"
                          ? `${loc.name} (Produksi)`
                          : loc.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex h-10 sm:h-9 items-center rounded-xl bg-slate-50/90 px-3 text-xs font-medium dark:bg-slate-800/45">
                  <span style={{ color: "var(--muted)" }}>Lokasi:</span>&nbsp;
                  <strong className="truncate text-[color:var(--fg)]">
                    {locations.find((l) => l.id === myOutletId)?.name ?? "-"}
                  </strong>
                </div>
              )}

              <div className="flex items-center gap-2 min-w-0">
                <label htmlFor="inv-dash-category" className="sr-only">
                  Filter kategori
                </label>
                <select
                  id="inv-dash-category"
                  className="input h-10 sm:h-9 flex-1"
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
                {hasFilters && (
                  <button
                    type="button"
                    className="btn-ghost h-10 sm:h-9 px-2.5 text-xs shrink-0"
                    onClick={() => {
                      if (isAdmin) setLocationFilter("");
                      setCategoryFilter("");
                      setQuery("");
                    }}
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          {stockRows.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title="Belum ada stok awal tercatat"
              description={
                isAdmin
                  ? "Mulai go-live modul stok dengan menginput saldo awal per outlet atau Central Kitchen di halaman Stok Awal."
                  : "Menunggu Super Admin mencatat stok awal untuk lokasi Anda."
              }
              action={
                isAdmin ? (
                  <Link href="/inventory/initial-stock" className="btn-primary">
                    <PackagePlus size={15} aria-hidden="true" />
                    Input Stok Awal
                  </Link>
                ) : undefined
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Search}
              title="Tidak ada stok yang cocok"
              description="Ubah kata kunci pencarian atau reset filter lokasi/kategori."
            />
          ) : (
            <>
              <div className="space-y-2.5 sm:hidden">
                {filtered.map((row) => {
                  const expStatus = getBatchExpiryStatus(
                    row.nearest_expiry,
                    row.expiry_warning_hours,
                  );
                  const low = isLowStock(row.total_qty, row.min_stock);
                  return (
                    <div
                      key={`${row.location_id}-${row.product_id}`}
                      className="card space-y-2 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">
                            {row.product_name}
                          </div>
                          <div
                            className="text-xs tabular-nums"
                            style={{ color: "var(--muted)" }}
                          >
                            {row.sku} · {row.location_name}
                            {row.category_name ? ` · ${row.category_name}` : ""}
                          </div>
                        </div>
                        <StockHealthIndicator expiryStatus={expStatus} low={low} />
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs tabular-nums dark:bg-slate-800/45">
                        <span>
                          <strong className="text-sm text-[color:var(--fg)]">
                            {row.total_qty.toLocaleString("id-ID")}
                          </strong>{" "}
                          <span style={{ color: "var(--muted)" }}>
                            {row.unit} ({row.active_batches} batch)
                          </span>
                        </span>
                        <span style={{ color: "var(--muted)" }}>
                          {row.nearest_expiry
                            ? `Exp: ${formatDateKeyID(isoToWIBDateKey(row.nearest_expiry))}`
                            : "Non-perishable"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden sm:block card overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Produk</th>
                      <th>Kategori</th>
                      <th>Lokasi</th>
                      <th className="text-right">Stok</th>
                      <th className="text-right">Batch</th>
                      <th>Exp Terdekat</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((row) => {
                      const expStatus = getBatchExpiryStatus(
                        row.nearest_expiry,
                        row.expiry_warning_hours,
                      );
                      const low = isLowStock(row.total_qty, row.min_stock);
                      return (
                        <tr
                          key={`${row.location_id}-${row.product_id}`}
                          className="tabular-nums"
                        >
                          <td className="font-semibold">{row.sku}</td>
                          <td className="font-medium">{row.product_name}</td>
                          <td style={{ color: "var(--muted)" }}>
                            {row.category_name ?? "-"}
                          </td>
                          <td>
                            {row.location_code
                              ? `${row.location_code} · ${row.location_name}`
                              : row.location_name}
                          </td>
                          <td className="text-right font-bold">
                            {row.total_qty.toLocaleString("id-ID")} {row.unit}
                          </td>
                          <td className="text-right">{row.active_batches}</td>
                          <td style={{ color: "var(--muted)" }}>
                            {row.nearest_expiry
                              ? formatDateKeyID(
                                  isoToWIBDateKey(row.nearest_expiry),
                                )
                              : "-"}
                          </td>
                          <td>
                            <StockHealthIndicator
                              expiryStatus={expStatus}
                              low={low}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      <BackToTop />
    </div>
  );
}
