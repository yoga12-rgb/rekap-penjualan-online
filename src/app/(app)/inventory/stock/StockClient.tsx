"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeftRight,
  Layers,
  Package,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { BackToTop } from "@/components/ui/BackToTop";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay } from "@/lib/date";
import type {
  CachedInvCategoryRow,
  CachedInvProductRow,
  CachedLocationRow,
} from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import {
  formatHoursLeftLabel,
  getBatchExpiryStatus,
  hoursUntilIso,
  isLowStock,
  type InvActiveBatchRow,
  type InvStockSummaryRow,
} from "../inventoryData";
import { recordDisposalAction } from "./actions";

type AlertTab = "all" | "expiring" | "low";
type DisposalType = "expired_out" | "damage_out" | "compliment_out" | "tester_out";

const DISPOSAL_OPTIONS: Array<{ value: DisposalType; label: string }> = [
  { value: "expired_out", label: "Kedaluwarsa (Expired)" },
  { value: "damage_out", label: "Rusak / Hancur" },
  { value: "compliment_out", label: "Compliment" },
  { value: "tester_out", label: "Tester / Sample" },
];

type StockRowWithMeta = InvStockSummaryRow;

function RowStatusIndicator({
  row,
  hasZeroStock,
  nowMs,
}: {
  row: StockRowWithMeta;
  hasZeroStock: boolean;
  nowMs: number;
}) {
  if (hasZeroStock) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-red-700 dark:bg-red-950/50 dark:text-red-300">
        <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
        Kosong
      </span>
    );
  }
  const exp = getBatchExpiryStatus(
    row.nearest_expiry,
    row.expiry_warning_hours,
    nowMs,
  );
  if (exp === "expired") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-red-700 dark:bg-red-950/50 dark:text-red-300">
        <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
        Expired
      </span>
    );
  }
  if (exp === "warning") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
        Segera Exp
      </span>
    );
  }
  if (isLowStock(row.total_qty, row.min_stock)) {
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

export function StockClient({
  isAdmin,
  myOutletId,
  initialNowMs,
  initialAlert,
  initialLocation,
  locations,
  categories,
  products,
  stockRows,
  batches,
  loadError,
}: {
  isAdmin: boolean;
  myOutletId: string | null;
  initialNowMs: number;
  initialAlert: AlertTab;
  initialLocation: string;
  locations: CachedLocationRow[];
  categories: CachedInvCategoryRow[];
  products: CachedInvProductRow[];
  stockRows: InvStockSummaryRow[];
  batches: InvActiveBatchRow[];
  loadError: string | null;
}) {
  const router = useRouter();
  const [alertTab, setAlertTab] = useState<AlertTab>(initialAlert);
  const [locationFilter, setLocationFilter] = useState<string>(initialLocation);
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [query, setQuery] = useState("");

  const [detailTarget, setDetailTarget] = useState<StockRowWithMeta | null>(null);
  const [disposalTarget, setDisposalTarget] = useState<{
    row: StockRowWithMeta;
    presetBatchId: string | null;
  } | null>(null);
  const [disposalType, setDisposalType] = useState<DisposalType>("expired_out");
  const [disposalBatchId, setDisposalBatchId] = useState<string>("");
  const [disposalQty, setDisposalQty] = useState<string>("1");
  const [disposalNotes, setDisposalNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const batchesByCell = useMemo(() => {
    const map = new Map<string, InvActiveBatchRow[]>();
    for (const b of batches) {
      const key = `${b.product_id}:${b.location_id}`;
      const list = map.get(key) ?? [];
      list.push(b);
      map.set(key, list);
    }
    return map;
  }, [batches]);

  const combinedRows = useMemo(() => {
    const rows: StockRowWithMeta[] = [...stockRows];
    if (alertTab === "low") {
      const existing = new Set(
        stockRows.map((r) => `${r.product_id}:${r.location_id}`),
      );
      const targetLocs = locationFilter
        ? locations.filter((l) => l.id === locationFilter)
        : isAdmin
          ? locations.filter((l) => l.location_type === "outlet")
          : locations.filter((l) => l.id === myOutletId);

      for (const p of products) {
        if (p.min_stock <= 0) continue;
        for (const loc of targetLocs) {
          const key = `${p.id}:${loc.id}`;
          if (existing.has(key)) continue;
          rows.push({
            product_id: p.id,
            sku: p.sku,
            product_name: p.name,
            unit: p.unit,
            is_perishable: p.is_perishable,
            location_id: loc.id,
            location_code: loc.code,
            location_name: loc.name,
            location_type: loc.location_type,
            total_qty: 0,
            active_batches: 0,
            nearest_expiry: null,
            oldest_produced_at: "",
            category_id: p.category_id,
            category_name: p.category_name,
            category_color: p.category_color,
            min_stock: p.min_stock,
            expiry_warning_hours: p.expiry_warning_hours,
            expiry_discount_percent: p.expiry_discount_percent,
            sort_order: p.sort_order,
          });
        }
      }
    }

    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (locationFilter && row.location_id !== locationFilter) return false;
      if (categoryFilter && row.category_id !== categoryFilter) return false;
      if (alertTab === "expiring") {
        const exp = getBatchExpiryStatus(
          row.nearest_expiry,
          row.expiry_warning_hours,
          initialNowMs,
        );
        if (exp !== "expired" && exp !== "warning") return false;
      } else if (alertTab === "low") {
        if (!isLowStock(row.total_qty, row.min_stock)) return false;
      }
      if (!q) return true;
      return (
        row.sku.toLowerCase().includes(q) ||
        row.product_name.toLowerCase().includes(q) ||
        row.location_name.toLowerCase().includes(q)
      );
    });
  }, [
    stockRows,
    alertTab,
    locationFilter,
    categoryFilter,
    query,
    locations,
    products,
    isAdmin,
    myOutletId,
    initialNowMs,
  ]);

  const detailBatches = useMemo(() => {
    if (!detailTarget) return [];
    return (
      batchesByCell.get(
        `${detailTarget.product_id}:${detailTarget.location_id}`,
      ) ?? []
    );
  }, [detailTarget, batchesByCell]);

  const disposalBatches = useMemo(() => {
    if (!disposalTarget) return [];
    return (
      batchesByCell.get(
        `${disposalTarget.row.product_id}:${disposalTarget.row.location_id}`,
      ) ?? []
    );
  }, [disposalTarget, batchesByCell]);

  const maxDisposalQty = useMemo(() => {
    if (!disposalTarget) return 0;
    if (disposalBatchId) {
      return (
        disposalBatches.find((b) => b.id === disposalBatchId)?.remaining_qty ?? 0
      );
    }
    return disposalTarget.row.total_qty;
  }, [disposalTarget, disposalBatchId, disposalBatches]);

  function openDisposalModal(row: StockRowWithMeta, batchId: string | null) {
    const exp = getBatchExpiryStatus(
      row.nearest_expiry,
      row.expiry_warning_hours,
      initialNowMs,
    );
    setDisposalTarget({ row, presetBatchId: batchId });
    setDisposalType(exp === "expired" ? "expired_out" : "damage_out");
    setDisposalBatchId(batchId ?? "");
    setDisposalQty("1");
    setDisposalNotes("");
  }

  function changeAlertTab(nextTab: AlertTab) {
    setAlertTab(nextTab);
    const params = new URLSearchParams();
    if (nextTab !== "all") params.set("alert", nextTab);
    if (isAdmin && locationFilter) params.set("location", locationFilter);
    const qs = params.toString();
    router.replace(qs ? `/inventory/stock?${qs}` : "/inventory/stock", {
      scroll: false,
    });
  }

  async function handleSubmitDisposal(e: React.FormEvent) {
    e.preventDefault();
    if (!disposalTarget || submitting) return;
    const qtyNum = Number(disposalQty);
    if (!Number.isInteger(qtyNum) || qtyNum < 1) {
      toast("Kuantitas harus bilangan bulat minimal 1.", "error");
      return;
    }
    if (qtyNum > maxDisposalQty) {
      toast(`Maksimal ${maxDisposalQty} unit tersedia.`, "error");
      return;
    }

    setSubmitting(true);
    const res = await recordDisposalAction({
      product_id: disposalTarget.row.product_id,
      location_id: disposalTarget.row.location_id,
      movement_type: disposalType,
      quantity: qtyNum,
      batch_id: disposalBatchId || null,
      notes: disposalNotes.trim() || null,
    });
    setSubmitting(false);

    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast(`Disposal ${qtyNum} ${disposalTarget.row.unit} berhasil dicatat.`, "success");
    setDisposalTarget(null);
    setDetailTarget(null);
    router.refresh();
  }

  const hasFilters = Boolean(
    (isAdmin && locationFilter) || categoryFilter || query,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Daftar Stok &amp; Batch
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Pantau stok aktif per lokasi, cek rincian batch FEFO, dan catat
            disposal non-penjualan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton />
          <Link href="/inventory/transfers/new" className="btn-outline h-9 text-xs sm:text-sm">
            <ArrowLeftRight size={15} aria-hidden="true" />
            Transfer Stok
          </Link>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Filter status stok"
        className="inline-flex flex-wrap gap-1 rounded-xl p-1"
        style={{ backgroundColor: "var(--hover)" }}
      >
        {(
          [
            { key: "all", label: "Semua Stok" },
            { key: "expiring", label: "Hampir / Expired" },
            { key: "low", label: "Stok Menipis" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={alertTab === tab.key}
            onClick={() => changeAlertTab(tab.key)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
              alertTab === tab.key
                ? "bg-brand text-white"
                : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loadError ? (
        <ErrorState title="Gagal memuat daftar stok" message={loadError} />
      ) : (
        <>
          <div className="card p-3 sm:p-3.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="relative min-w-0">
                <label htmlFor="stock-search" className="sr-only">
                  Cari produk atau SKU
                </label>
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="stock-search"
                  type="search"
                  className={cn("input h-10 sm:h-9 pl-9", query && "pr-9")}
                  placeholder="Cari SKU, nama produk, atau lokasi..."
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
                  <label htmlFor="stock-location" className="sr-only">
                    Filter lokasi
                  </label>
                  <select
                    id="stock-location"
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
                <label htmlFor="stock-category" className="sr-only">
                  Filter kategori
                </label>
                <select
                  id="stock-category"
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

          {combinedRows.length === 0 ? (
            <EmptyState
              icon={Package}
              title="Tidak ada data stok"
              description={
                alertTab === "expiring"
                  ? "Tidak ada batch yang mendekati atau melewati tanggal kedaluwarsa."
                  : alertTab === "low"
                    ? "Semua produk dengan batas minimum berada pada jumlah aman."
                    : "Belum ada stok aktif yang sesuai dengan filter."
              }
            />
          ) : (
            <>
              <div className="space-y-2.5 sm:hidden">
                {combinedRows.map((row) => {
                  const hasZero = row.total_qty === 0;
                  return (
                    <div
                      key={`${row.location_id}-${row.product_id}`}
                      className="card space-y-2.5 p-3.5"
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
                          </div>
                        </div>
                        <RowStatusIndicator
                          row={row}
                          hasZeroStock={hasZero}
                          nowMs={initialNowMs}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs tabular-nums dark:bg-slate-800/45">
                        <span>
                          <strong className="text-sm text-[color:var(--fg)]">
                            {row.total_qty.toLocaleString("id-ID")}
                          </strong>{" "}
                          <span style={{ color: "var(--muted)" }}>
                            {row.unit}
                            {row.min_stock > 0 ? ` / min ${row.min_stock}` : ""}
                          </span>
                        </span>
                        <span style={{ color: "var(--muted)" }}>
                          {row.active_batches} batch
                        </span>
                      </div>
                      {!hasZero && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="btn-outline h-9 flex-1 text-xs"
                            onClick={() => setDetailTarget(row)}
                          >
                            <Layers size={14} aria-hidden="true" />
                            Batch
                          </button>
                          <button
                            type="button"
                            className="btn-outline h-9 flex-1 text-xs text-red-600 dark:text-red-400"
                            onClick={() => openDisposalModal(row, null)}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            Buang
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="hidden sm:block card overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Produk</th>
                      <th>Kategori</th>
                      <th>Lokasi</th>
                      <th className="text-right">Stok</th>
                      <th className="text-right">Batch</th>
                      <th>Exp Terdekat</th>
                      <th>Status</th>
                      <th className="text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {combinedRows.map((row) => {
                      const hasZero = row.total_qty === 0;
                      const hoursLeft = row.nearest_expiry
                        ? hoursUntilIso(row.nearest_expiry, initialNowMs)
                        : null;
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
                              {row.sku}
                            </div>
                          </td>
                          <td style={{ color: "var(--muted)" }}>
                            {row.category_name ?? "-"}
                          </td>
                          <td>
                            {row.location_code
                              ? `${row.location_code} · ${row.location_name}`
                              : row.location_name}
                          </td>
                          <td className="text-right">
                            <span className="font-bold">
                              {row.total_qty.toLocaleString("id-ID")} {row.unit}
                            </span>
                            {row.min_stock > 0 && (
                              <div
                                className="text-[11px]"
                                style={{ color: "var(--muted)" }}
                              >
                                Min {row.min_stock.toLocaleString("id-ID")}
                              </div>
                            )}
                          </td>
                          <td className="text-right">{row.active_batches}</td>
                          <td style={{ color: "var(--muted)" }}>
                            {row.nearest_expiry ? (
                              <div>
                                <div>{isoToWIBDisplay(row.nearest_expiry)}</div>
                                {hoursLeft !== null && (
                                  <div className="text-[11px]">
                                    {formatHoursLeftLabel(hoursLeft)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td>
                            <RowStatusIndicator
                              row={row}
                              hasZeroStock={hasZero}
                              nowMs={initialNowMs}
                            />
                          </td>
                          <td className="text-right">
                            {hasZero ? (
                              <span
                                className="text-xs"
                                style={{ color: "var(--muted)" }}
                              >
                                -
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  className="btn-outline h-8 px-2.5 text-xs"
                                  onClick={() => setDetailTarget(row)}
                                >
                                  <Layers size={13} aria-hidden="true" />
                                  Batch
                                </button>
                                <button
                                  type="button"
                                  className="btn-outline h-8 px-2.5 text-xs text-red-600 dark:text-red-400"
                                  onClick={() => openDisposalModal(row, null)}
                                >
                                  <Trash2 size={13} aria-hidden="true" />
                                  Buang
                                </button>
                              </div>
                            )}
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

      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={
          detailTarget
            ? `Batch Aktif — ${detailTarget.product_name}`
            : "Batch Aktif"
        }
        size="lg"
        closeOnBackdrop
      >
        {detailTarget && (
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50/90 px-3 py-2 text-xs dark:bg-slate-800/45">
              <strong className="text-[color:var(--fg)]">
                {detailTarget.sku}
              </strong>{" "}
              ·{" "}
              <span style={{ color: "var(--muted)" }}>
                {detailTarget.location_name} · Total{" "}
                {detailTarget.total_qty.toLocaleString("id-ID")}{" "}
                {detailTarget.unit}
              </span>
            </div>
            <div className="space-y-2">
              {detailBatches.map((batch) => {
                const status = getBatchExpiryStatus(
                  batch.expires_at,
                  detailTarget.expiry_warning_hours,
                  initialNowMs,
                );
                const hoursLeft = batch.expires_at
                  ? hoursUntilIso(batch.expires_at, initialNowMs)
                  : null;
                return (
                  <div
                    key={batch.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50/90 p-3 text-xs dark:bg-slate-800/45"
                  >
                    <div className="space-y-0.5 tabular-nums min-w-0">
                      <div className="font-semibold text-[color:var(--fg)]">
                        Sisa {batch.remaining_qty.toLocaleString("id-ID")} /{" "}
                        {batch.initial_qty.toLocaleString("id-ID")}{" "}
                        {detailTarget.unit}
                      </div>
                      <div style={{ color: "var(--muted)" }}>
                        Produksi: {isoToWIBDisplay(batch.produced_at)}
                      </div>
                      <div style={{ color: "var(--muted)" }}>
                        Kedaluwarsa:{" "}
                        {batch.expires_at
                          ? `${isoToWIBDisplay(batch.expires_at)} (${formatHoursLeftLabel(hoursLeft ?? Number.POSITIVE_INFINITY)})`
                          : "Non-perishable"}
                      </div>
                      {batch.notes && (
                        <div
                          className="italic"
                          style={{ color: "var(--muted)" }}
                        >
                          {batch.notes}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {status === "expired" && (
                        <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
                          Expired
                        </span>
                      )}
                      {status === "warning" && (
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                          Segera Exp
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn-outline h-8 px-2.5 text-xs text-red-600 dark:text-red-400"
                        onClick={() => openDisposalModal(detailTarget, batch.id)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Buang
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(disposalTarget)}
        onClose={() => !submitting && setDisposalTarget(null)}
        title="Catat Pengeluaran / Disposal Stok"
        size="md"
      >
        {disposalTarget && (
          <form onSubmit={handleSubmitDisposal} className="space-y-3.5">
            <div className="rounded-xl bg-slate-50/90 px-3 py-2 text-xs dark:bg-slate-800/45">
              <div className="font-semibold text-sm text-[color:var(--fg)]">
                {disposalTarget.row.product_name}
              </div>
              <div style={{ color: "var(--muted)" }}>
                {disposalTarget.row.sku} · {disposalTarget.row.location_name} ·
                Tersedia maks {maxDisposalQty.toLocaleString("id-ID")}{" "}
                {disposalTarget.row.unit}
              </div>
            </div>

            <div>
              <label htmlFor="disp-type" className="label">
                Jenis Pengeluaran
              </label>
              <select
                id="disp-type"
                className="input mt-1"
                value={disposalType}
                onChange={(e) => setDisposalType(e.target.value as DisposalType)}
              >
                {DISPOSAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="disp-batch" className="label">
                Pilih Batch
              </label>
              <select
                id="disp-batch"
                className="input mt-1"
                value={disposalBatchId}
                onChange={(e) => setDisposalBatchId(e.target.value)}
              >
                <option value="">Otomatis FEFO (yang paling cepat expired)</option>
                {disposalBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    Sisa {b.remaining_qty} · Prod {isoToWIBDisplay(b.produced_at)}
                    {b.expires_at ? ` · Exp ${isoToWIBDisplay(b.expires_at)}` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="disp-qty" className="label">
                Kuantitas ({disposalTarget.row.unit})
              </label>
              <input
                id="disp-qty"
                type="number"
                inputMode="numeric"
                min={1}
                max={Math.max(1, maxDisposalQty)}
                step={1}
                required
                className="input mt-1 tabular-nums"
                value={disposalQty}
                onChange={(e) => setDisposalQty(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="disp-notes" className="label">
                Catatan (opsional)
              </label>
              <textarea
                id="disp-notes"
                rows={2}
                maxLength={500}
                className="input mt-1"
                placeholder="Alasan atau keterangan tambahan..."
                value={disposalNotes}
                onChange={(e) => setDisposalNotes(e.target.value)}
              />
            </div>

            <div
              className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
              style={{ borderColor: "var(--border)" }}
            >
              <button
                type="button"
                className="btn-outline"
                disabled={submitting}
                onClick={() => setDisposalTarget(null)}
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn-primary"
                disabled={submitting || maxDisposalQty <= 0}
              >
                {submitting ? "Menyimpan..." : "Simpan Disposal"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <BackToTop />
    </div>
  );
}
