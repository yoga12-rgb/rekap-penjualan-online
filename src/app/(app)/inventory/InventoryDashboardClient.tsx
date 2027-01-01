"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Factory,
  FileBarChart,
  History,
  MessageSquarePlus,
  Package,
  PackageMinus,
  PackagePlus,
  Scale,
  Search,
  ShoppingBag,
  Table,
  Tags,
  X,
} from "lucide-react";
import { toast } from "@/components/Toast";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { BackToTop } from "@/components/ui/BackToTop";
import { formatDateKeyID, isoToWIBDateKey, isoToWIBDisplay } from "@/lib/date";
import type {
  CachedInvCategoryRow,
  CachedLocationRow,
} from "@/lib/mastersCache";
import { cn, formatIDR } from "@/lib/utils";
import {
  formatHoursLeftLabel,
  getBatchExpiryStatus,
  isLowStock,
  type InvExpiringBatchAlert,
  type InvLowStockAlert,
  type InvRebalancingSuggestion,
  type InvStockSummaryRow,
} from "./inventoryData";
import {
  createRestockRequestAction,
  updateRestockRequestStatusAction,
} from "./restockActions";
import {
  reportStockoutAction,
  resolveStockoutAction,
} from "./stockoutActions";
import {
  DELIVERY_SESSION_LABELS,
  formatTransitDurationHours,
} from "./transfers/transferUtils";

export type OpenStockoutCardItem = {
  id: string;
  locationId: string;
  locationLabel: string;
  productId: string;
  sku: string;
  productName: string;
  stockedOutAt: string;
  source: "auto_sale" | "auto_online" | "auto_disposal" | "auto_opname" | "manual";
  notes: string | null;
};

const STOCKOUT_SOURCE_LABEL: Record<OpenStockoutCardItem["source"], string> = {
  auto_sale: "Otomatis Penjualan",
  auto_online: "Otomatis Online",
  auto_disposal: "Otomatis Disposal",
  auto_opname: "Otomatis Opname",
  manual: "Manual",
};

export type DelayedTransferAlertItem = {
  id: string;
  code: string;
  fromLabel: string;
  toLabel: string;
  courierName: string | null;
  deliverySession: "morning" | "afternoon" | null;
  shippedAt: string;
};

export type TransferLossAlertItem = {
  transferId: string;
  code: string;
  fromLabel: string;
  toLabel: string;
  receivedAt: string | null;
  totalLossQty: number;
  estLossValue: number;
};

export type OpenRestockRequestCardItem = {
  id: string;
  outletId: string;
  outletLabel: string;
  productId: string;
  sku: string;
  productName: string;
  unit: string;
  requestedQty: number;
  neededDate: string;
  neededSession: "morning" | "afternoon";
  notes: string | null;
  createdAt: string;
};

function StockKpiCard({
  label,
  value,
  subtext,
  valueClassName,
  href,
}: {
  label: string;
  value: string;
  subtext: string;
  valueClassName?: string;
  href?: string;
}) {
  const inner = (
    <>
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
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="card min-w-0 p-3 sm:p-4 transition hover:bg-[var(--hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
      >
        {inner}
      </Link>
    );
  }

  return <div className="card min-w-0 p-3 sm:p-4">{inner}</div>;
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
  isCentralKitchen,
  myOutletId,
  todayDate,
  initialNowMs,
  initialNowWibLocal,
  locations,
  categories,
  activeProducts,
  activeProductsCount,
  stockRows,
  expiringAlerts,
  lowStockAlerts,
  delayedTransfers,
  recentLossAlerts,
  openRestockRequests,
  openStockouts,
  rebalancingSuggestions,
  pendingTransfersCount,
  loadError,
}: {
  isAdmin: boolean;
  isCentralKitchen: boolean;
  myOutletId: string | null;
  todayDate: string;
  initialNowMs: number;
  initialNowWibLocal: string;
  locations: CachedLocationRow[];
  categories: CachedInvCategoryRow[];
  activeProducts: Array<{ id: string; sku: string; name: string; unit: string }>;
  activeProductsCount: number;
  stockRows: InvStockSummaryRow[];
  expiringAlerts: InvExpiringBatchAlert[];
  lowStockAlerts: InvLowStockAlert[];
  delayedTransfers: DelayedTransferAlertItem[];
  recentLossAlerts: TransferLossAlertItem[];
  openRestockRequests: OpenRestockRequestCardItem[];
  openStockouts: OpenStockoutCardItem[];
  rebalancingSuggestions: InvRebalancingSuggestion[];
  pendingTransfersCount: number;
  loadError: string | null;
}) {
  const router = useRouter();
  const [locationFilter, setLocationFilter] = useState(
    isAdmin ? "" : (myOutletId ?? ""),
  );
  const [categoryFilter, setCategoryFilter] = useState("");
  const [query, setQuery] = useState("");

  const retailOutlets = useMemo(
    () => locations.filter((l) => l.location_type === "outlet"),
    [locations],
  );
  const [restockOpen, setRestockOpen] = useState(false);
  const [restockOutletId, setRestockOutletId] = useState(
    isAdmin ? (retailOutlets[0]?.id ?? "") : (myOutletId ?? ""),
  );
  const [restockProductId, setRestockProductId] = useState(
    activeProducts[0]?.id ?? "",
  );
  const [restockQty, setRestockQty] = useState("5");
  const [restockDate, setRestockDate] = useState(todayDate);
  const [restockSession, setRestockSession] = useState<"morning" | "afternoon">(
    "morning",
  );
  const [restockNotes, setRestockNotes] = useState("");
  const [restockBusy, setRestockBusy] = useState(false);
  const [reqActionBusyId, setReqActionBusyId] = useState<string | null>(null);
  const [cancelReqTarget, setCancelReqTarget] =
    useState<OpenRestockRequestCardItem | null>(null);

  const [stockoutOpen, setStockoutOpen] = useState(false);
  const [stockoutOutletId, setStockoutOutletId] = useState(
    isAdmin ? (retailOutlets[0]?.id ?? "") : (myOutletId ?? ""),
  );
  const [stockoutProductId, setStockoutProductId] = useState(
    activeProducts[0]?.id ?? "",
  );
  const [stockoutAt, setStockoutAt] = useState(initialNowWibLocal);
  const [stockoutNotes, setStockoutNotes] = useState("");
  const [stockoutBusy, setStockoutBusy] = useState(false);
  const [resolveBusyId, setResolveBusyId] = useState<string | null>(null);

  function openStockoutModal() {
    setStockoutOutletId(
      isAdmin ? (retailOutlets[0]?.id ?? "") : (myOutletId ?? ""),
    );
    setStockoutProductId(activeProducts[0]?.id ?? "");
    setStockoutAt(initialNowWibLocal);
    setStockoutNotes("");
    setStockoutOpen(true);
  }

  async function handleSubmitStockout(e: React.FormEvent) {
    e.preventDefault();
    if (stockoutBusy) return;
    setStockoutBusy(true);
    const res = await reportStockoutAction({
      location_id: stockoutOutletId,
      product_id: stockoutProductId,
      stocked_out_at: stockoutAt.trim() || null,
      notes: stockoutNotes.trim() || null,
    });
    setStockoutBusy(false);
    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Laporan stok habis tersimpan.", "success");
    setStockoutOpen(false);
    router.refresh();
  }

  async function handleResolveStockout(eventId: string) {
    setResolveBusyId(eventId);
    const res = await resolveStockoutAction(eventId);
    setResolveBusyId(null);
    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Catatan stok habis ditandai sudah terisi.", "success");
    router.refresh();
  }

  function openRestockModal() {
    setRestockOutletId(
      isAdmin ? (retailOutlets[0]?.id ?? "") : (myOutletId ?? ""),
    );
    setRestockProductId(activeProducts[0]?.id ?? "");
    setRestockQty("5");
    setRestockDate(todayDate);
    setRestockSession("morning");
    setRestockNotes("");
    setRestockOpen(true);
  }

  async function handleSubmitRestock(e: React.FormEvent) {
    e.preventDefault();
    if (restockBusy) return;
    setRestockBusy(true);
    const res = await createRestockRequestAction({
      outlet_id: restockOutletId,
      product_id: restockProductId,
      requested_qty: Number(restockQty),
      needed_date: restockDate,
      needed_session: restockSession,
      notes: restockNotes.trim() || null,
    });
    setRestockBusy(false);
    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Permintaan tambahan stok terkirim ke PRO.", "success");
    setRestockOpen(false);
    router.refresh();
  }

  async function handleUpdateRestockStatus(
    id: string,
    status: "fulfilled" | "cancelled",
  ) {
    setReqActionBusyId(id);
    const res = await updateRestockRequestStatusAction(id, status);
    setReqActionBusyId(null);
    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast(
      status === "fulfilled"
        ? "Permintaan ditandai selesai."
        : "Permintaan stok dibatalkan.",
      "success",
    );
    setCancelReqTarget(null);
    router.refresh();
  }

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
    for (const row of filtered) {
      totalUnits += row.total_qty;
      totalBatches += row.active_batches;
    }
    return { totalUnits, totalBatches };
  }, [filtered]);

  const hasFilters = Boolean(
    (isAdmin && locationFilter) || categoryFilter || query,
  );
  const expiredCount = expiringAlerts.filter((a) => a.hoursLeft <= 0).length;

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
            Pantau stok aktif, peringatan kedaluwarsa, penjualan FEFO, dan
            transfer antar lokasi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton />
          {!isCentralKitchen && (
            <>
              <button
                type="button"
                className="btn-outline h-9 text-xs sm:text-sm"
                onClick={openStockoutModal}
              >
                <Clock size={15} aria-hidden="true" />
                Lapor Stok Habis
              </button>
              <button
                type="button"
                className="btn-outline h-9 text-xs sm:text-sm"
                onClick={openRestockModal}
              >
                <MessageSquarePlus size={15} aria-hidden="true" />
                Minta Tambahan Stok
              </button>
              <Link href="/inventory/sales" className="btn-outline h-9 text-xs sm:text-sm">
                <ShoppingBag size={15} aria-hidden="true" />
                Jual Stok
              </Link>
            </>
          )}
          <Link href="/inventory/transfers/new" className="btn-outline h-9 text-xs sm:text-sm">
            <ArrowLeftRight size={15} aria-hidden="true" />
            Transfer
          </Link>
          {isAdmin && (
            <Link href="/inventory/initial-stock" className="btn-primary h-9 text-xs sm:text-sm">
              <PackagePlus size={15} aria-hidden="true" />
              Stok Awal
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StockKpiCard
          label="Total Stok Aktif"
          value={stats.totalUnits.toLocaleString("id-ID")}
          subtext={`${activeProductsCount} SKU · ${locations.length} lokasi`}
          href="/inventory/stock"
        />
        <StockKpiCard
          label="Batch Aktif"
          value={stats.totalBatches.toLocaleString("id-ID")}
          subtext={`${filtered.length.toLocaleString("id-ID")} baris produk/lokasi`}
          href="/inventory/stock"
        />
        <StockKpiCard
          label="Segera / Sudah Exp"
          value={expiringAlerts.length.toLocaleString("id-ID")}
          subtext={
            expiredCount > 0
              ? `${expiredCount} batch sudah expired`
              : "dalam batas peringatan"
          }
          valueClassName={
            expiringAlerts.length > 0
              ? "text-red-600 dark:text-red-400"
              : undefined
          }
          href="/inventory/stock?alert=expiring"
        />
        <StockKpiCard
          label="Stok Menipis"
          value={lowStockAlerts.length.toLocaleString("id-ID")}
          subtext="di bawah atau sama min. stok"
          valueClassName={
            lowStockAlerts.length > 0
              ? "text-amber-700 dark:text-amber-300"
              : undefined
          }
          href="/inventory/stock?alert=low"
        />
      </div>

      {delayedTransfers.length > 0 && (
        <section className="card space-y-2.5 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
                <Clock size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-red-600 dark:text-red-400">
                  {delayedTransfers.length} Pengiriman Terlambat (&gt; 3 Jam)
                </h2>
                <p className="text-xs" style={{ color: "var(--muted)" }}>
                  Cek kurir atau segera konfirmasi penerimaan di outlet tujuan.
                </p>
              </div>
            </div>
            <Link
              href="/inventory/transfers"
              className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
            >
              Buka Transfer
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
          <ul className="space-y-1.5">
            {delayedTransfers.slice(0, 4).map((tr) => (
              <li key={tr.id}>
                <Link
                  href={`/inventory/transfers/${tr.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs transition hover:bg-[var(--hover)] dark:bg-slate-800/45"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-semibold">{tr.code}</span>{" "}
                    <span style={{ color: "var(--muted)" }}>
                      · {tr.fromLabel} → {tr.toLabel}
                      {tr.courierName ? ` · Kurir: ${tr.courierName}` : ""}
                      {tr.deliverySession
                        ? ` · ${DELIVERY_SESSION_LABELS[tr.deliverySession]}`
                        : ""}
                    </span>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-red-600 dark:text-red-400">
                    {formatTransitDurationHours(tr.shippedAt, initialNowMs)} di jalan
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {openStockouts.length > 0 && (
        <section className="card space-y-2.5 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
                <Clock size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold">
                  Stok Habis Aktif / Stockout ({openStockouts.length})
                </h2>
                <p className="text-xs" style={{ color: "var(--muted)" }}>
                  Otomatis tertutup saat stok baru masuk atau tandai terisi
                  secara manual.
                </p>
              </div>
            </div>
          </div>
          <ul className="space-y-2">
            {openStockouts.slice(0, 6).map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs dark:bg-slate-800/45"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm">
                    {item.sku} — {item.productName}
                  </div>
                  <div style={{ color: "var(--muted)" }}>
                    {item.locationLabel} · Habis{" "}
                    {isoToWIBDisplay(item.stockedOutAt)} ·{" "}
                    {STOCKOUT_SOURCE_LABEL[item.source]}
                    {item.notes ? ` · ${item.notes}` : ""}
                  </div>
                </div>
                {(isAdmin ||
                  isCentralKitchen ||
                  item.locationId === myOutletId) && (
                  <button
                    type="button"
                    className="btn-outline h-8 px-2.5 text-xs shrink-0"
                    disabled={resolveBusyId === item.id}
                    onClick={() => void handleResolveStockout(item.id)}
                  >
                    <CheckCircle2 size={13} aria-hidden="true" />
                    {resolveBusyId === item.id ? "Menyimpan..." : "Tandai Terisi"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {openRestockRequests.length > 0 && (
        <section className="card space-y-2.5 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
                <MessageSquarePlus size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold">
                  Permintaan Tambahan Stok Aktif ({openRestockRequests.length})
                </h2>
                <p className="text-xs" style={{ color: "var(--muted)" }}>
                  Request mendesak dari outlet yang belum dipenuhi PRO.
                </p>
              </div>
            </div>
            {(isAdmin || isCentralKitchen) && (
              <Link
                href="/inventory/production"
                className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
              >
                Proses di Planner
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            )}
          </div>
          <ul className="space-y-2">
            {openRestockRequests.slice(0, 6).map((req) => (
              <li
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs dark:bg-slate-800/45"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm">
                    {req.sku} — {req.productName}{" "}
                    <span className="tabular-nums text-red-600 dark:text-red-400">
                      +{req.requestedQty} {req.unit}
                    </span>
                  </div>
                  <div style={{ color: "var(--muted)" }}>
                    {req.outletLabel} · Butuh {formatDateKeyID(req.neededDate)} (
                    {DELIVERY_SESSION_LABELS[req.neededSession]})
                    {req.notes ? ` · ${req.notes}` : ""}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {(isAdmin || isCentralKitchen) && (
                    <button
                      type="button"
                      className="btn-outline h-8 px-2.5 text-xs"
                      disabled={reqActionBusyId === req.id}
                      onClick={() =>
                        void handleUpdateRestockStatus(req.id, "fulfilled")
                      }
                    >
                      <CheckCircle2 size={13} aria-hidden="true" />
                      Selesai
                    </button>
                  )}
                  {(isAdmin ||
                    isCentralKitchen ||
                    req.outletId === myOutletId) && (
                    <button
                      type="button"
                      className="btn-ghost h-8 px-2 text-xs text-red-600 dark:text-red-400"
                      disabled={reqActionBusyId === req.id}
                      onClick={() => setCancelReqTarget(req)}
                    >
                      Batal
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pendingTransfersCount > 0 && (
        <Link
          href={
            isAdmin
              ? "/inventory/transfers?box=all"
              : "/inventory/transfers?box=incoming"
          }
          className="card flex items-center justify-between gap-3 p-3.5 sm:p-4 transition hover:bg-[var(--hover)]"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
              <ArrowLeftRight size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold">
                {pendingTransfersCount.toLocaleString("id-ID")} transfer
                menunggu proses
              </div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Buka daftar transfer untuk mengirim atau mengonfirmasi
                penerimaan.
              </div>
            </div>
          </div>
          <ArrowRight
            size={16}
            className="shrink-0 text-slate-500 dark:text-slate-400"
            aria-hidden="true"
          />
        </Link>
      )}

      {(expiringAlerts.length > 0 || lowStockAlerts.length > 0) && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {expiringAlerts.length > 0 && (
            <section className="card space-y-3 p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
                    <AlertTriangle size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold">
                      Batch Hampir / Sudah Expired ({expiringAlerts.length})
                    </h2>
                    <p className="text-xs" style={{ color: "var(--muted)" }}>
                      Prioritaskan penjualan FEFO atau catat disposal.
                    </p>
                  </div>
                </div>
                <Link
                  href="/inventory/stock?alert=expiring"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                >
                  Lihat semua
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
              <ul className="space-y-2">
                {expiringAlerts.slice(0, 6).map((item) => {
                  const expired = item.hoursLeft <= 0;
                  return (
                    <li
                      key={item.batchId}
                      className="flex items-center justify-between gap-3 rounded-xl bg-slate-50/90 px-3 py-2 dark:bg-slate-800/45"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">
                          {item.productName}
                        </div>
                        <div
                          className="truncate text-xs tabular-nums"
                          style={{ color: "var(--muted)" }}
                        >
                          {item.locationLabel} ·{" "}
                          {item.remainingQty.toLocaleString("id-ID")}{" "}
                          {item.unit}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
                        <span
                          className={cn(
                            "text-xs font-semibold whitespace-nowrap",
                            expired
                              ? "text-red-600 dark:text-red-400"
                              : "text-amber-700 dark:text-amber-300",
                          )}
                        >
                          {formatHoursLeftLabel(item.hoursLeft)}
                        </span>
                        {!expired && item.discountPercent > 0 && (
                          <span
                            className="text-[11px]"
                            style={{ color: "var(--muted)" }}
                          >
                            Saran diskon {Math.round(item.discountPercent)}%
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {lowStockAlerts.length > 0 && (
            <section className="card space-y-3 p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                    <PackageMinus size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold">
                      Stok Di Bawah Minimum ({lowStockAlerts.length})
                    </h2>
                    <p className="text-xs" style={{ color: "var(--muted)" }}>
                      Termasuk lokasi dengan stok 0 unit.
                    </p>
                  </div>
                </div>
                <Link
                  href="/inventory/stock?alert=low"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                >
                  Lihat semua
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
              <ul className="space-y-2">
                {lowStockAlerts.slice(0, 6).map((item) => (
                  <li
                    key={item.key}
                    className="flex items-center justify-between gap-3 rounded-xl bg-slate-50/90 px-3 py-2 dark:bg-slate-800/45"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">
                        {item.productName}
                      </div>
                      <div
                        className="truncate text-xs"
                        style={{ color: "var(--muted)" }}
                      >
                        {item.locationLabel}
                      </div>
                    </div>
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold tabular-nums whitespace-nowrap",
                        item.qty === 0
                          ? "text-red-600 dark:text-red-400"
                          : "text-amber-700 dark:text-amber-300",
                      )}
                    >
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          item.qty === 0 ? "bg-red-500" : "bg-amber-500",
                        )}
                        aria-hidden="true"
                      />
                      {item.qty.toLocaleString("id-ID")} / min{" "}
                      {item.minStock.toLocaleString("id-ID")} {item.unit}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {isAdmin &&
        (recentLossAlerts.length > 0 || rebalancingSuggestions.length > 0) && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {recentLossAlerts.length > 0 && (
              <section className="card space-y-3 p-3.5 sm:p-4">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                    <AlertTriangle size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold">
                      Alert Selisih Pengiriman (7H) · {recentLossAlerts.length}
                    </h2>
                    <p className="text-xs" style={{ color: "var(--muted)" }}>
                      Surat transfer diterima dengan susut transit.
                    </p>
                  </div>
                </div>
                <ul className="space-y-2">
                  {recentLossAlerts.slice(0, 6).map((item) => (
                    <li key={item.transferId}>
                      <Link
                        href={`/inventory/transfers/${item.transferId}`}
                        className="flex items-center justify-between gap-3 rounded-xl bg-slate-50/90 px-3 py-2 text-xs transition hover:bg-[var(--hover)] dark:bg-slate-800/45"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-sm">
                            {item.code}
                          </div>
                          <div
                            className="truncate"
                            style={{ color: "var(--muted)" }}
                          >
                            {item.fromLabel} → {item.toLabel}
                            {item.receivedAt
                              ? ` · ${isoToWIBDisplay(item.receivedAt)}`
                              : ""}
                          </div>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <div className="font-semibold text-amber-700 dark:text-amber-300">
                            Susut {item.totalLossQty} unit
                          </div>
                          {item.estLossValue > 0 && (
                            <div
                              className="text-[11px]"
                              style={{ color: "var(--muted)" }}
                            >
                              est. {formatIDR(item.estLossValue)}
                            </div>
                          )}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {rebalancingSuggestions.length > 0 && (
              <section className="card space-y-3 p-3.5 sm:p-4">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    <Scale size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold">
                      Saran Rebalancing Antar-Outlet ({rebalancingSuggestions.length})
                    </h2>
                    <p className="text-xs" style={{ color: "var(--muted)" }}>
                      Geser stok surplus / hampir expired ke outlet defisit.
                    </p>
                  </div>
                </div>
                <ul className="space-y-2">
                  {rebalancingSuggestions.slice(0, 6).map((s) => (
                    <li
                      key={s.key}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs dark:bg-slate-800/45"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-semibold text-sm">
                          {s.fromExpiringSoon && (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-amber-500"
                              title="Donor memiliki batch segera expired"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">
                            {s.sku} — {s.productName}
                          </span>
                        </div>
                        <div
                          className="truncate tabular-nums"
                          style={{ color: "var(--muted)" }}
                        >
                          {s.fromLabel} ({s.fromQty}) → {s.toLabel} ({s.toQty}) ·
                          Saran {s.suggestedQty} {s.unit}
                        </div>
                        {typeof s.estSavedValueRp === "number" &&
                          s.estSavedValueRp > 0 && (
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                              <span className="font-medium text-emerald-700 dark:text-emerald-300">
                                Est. selamatkan {formatIDR(s.estSavedValueRp)}
                              </span>
                              <span style={{ color: "var(--muted)" }}>
                                ·{" "}
                                {s.estSavedValueRp < 50000
                                  ? "Saran: Tim Ops"
                                  : "Tim Ops / Jasa Kirim"}
                              </span>
                            </div>
                          )}
                      </div>
                      <Link
                        href={`/inventory/transfers/new?from=${s.fromLocationId}&to=${s.toLocationId}&product=${s.productId}&qty=${s.suggestedQty}`}
                        className="btn-outline h-8 px-2.5 text-xs shrink-0"
                      >
                        Transfer
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

      <div className="flex flex-wrap gap-2">
        <Link
          href="/inventory/stock"
          className="btn-outline h-9 text-xs sm:text-sm"
        >
          <Package size={15} aria-hidden="true" />
          Daftar Stok &amp; Batch
        </Link>
        {!isCentralKitchen && (
          <Link
            href="/inventory/sales"
            className="btn-outline h-9 text-xs sm:text-sm"
          >
            <ShoppingBag size={15} aria-hidden="true" />
            Penjualan Stok
          </Link>
        )}
        <Link
          href="/inventory/transfers"
          className="btn-outline h-9 text-xs sm:text-sm"
        >
          <ArrowLeftRight size={15} aria-hidden="true" />
          Transfer Stok
        </Link>
        <Link
          href="/inventory/opname"
          className="btn-outline h-9 text-xs sm:text-sm"
        >
          <ClipboardCheck size={15} aria-hidden="true" />
          Stock Opname
        </Link>
        {!isCentralKitchen && (
          <Link
            href="/inventory/eod"
            className="btn-outline h-9 text-xs sm:text-sm"
          >
            <FileBarChart size={15} aria-hidden="true" />
            Laporan EOD / WA
          </Link>
        )}
        <Link
          href="/inventory/matrix"
          className="btn-outline h-9 text-xs sm:text-sm"
        >
          <Table size={15} aria-hidden="true" />
          Matriks Stok
        </Link>
        {(isAdmin || isCentralKitchen) && (
          <Link
            href="/inventory/production"
            className="btn-outline h-9 text-xs sm:text-sm"
          >
            <Factory size={15} aria-hidden="true" />
            Produksi &amp; Planner
          </Link>
        )}
        {isAdmin && (
          <>
            <Link
              href="/inventory/activity"
              className="btn-outline h-9 text-xs sm:text-sm"
            >
              <History size={15} aria-hidden="true" />
              Log Aktivitas
            </Link>
            <Link
              href="/inventory/master/categories"
              className="btn-outline h-9 text-xs sm:text-sm"
            >
              <Tags size={15} aria-hidden="true" />
              Kategori ({categories.length})
            </Link>
            <Link
              href="/inventory/master/products"
              className="btn-outline h-9 text-xs sm:text-sm"
            >
              <Boxes size={15} aria-hidden="true" />
              Produk ({activeProductsCount})
            </Link>
          </>
        )}
      </div>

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
                    initialNowMs,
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
                        initialNowMs,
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

      <Modal
        open={stockoutOpen}
        onClose={() => !stockoutBusy && setStockoutOpen(false)}
        title="Lapor Stok Habis (Stockout)"
        size="md"
      >
        <form onSubmit={handleSubmitStockout} className="space-y-3.5">
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Catat jam varian mulai habis agar prediksi produksi tidak
            meremehkan permintaan nyata.
          </p>
          {isAdmin && (
            <div>
              <label htmlFor="stockout-outlet" className="label">
                Outlet
              </label>
              <select
                id="stockout-outlet"
                className="input mt-1 h-9"
                value={stockoutOutletId}
                onChange={(e) => setStockoutOutletId(e.target.value)}
                required
              >
                {retailOutlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.code ? `${o.code} · ${o.name}` : o.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="stockout-product" className="label">
              Produk
            </label>
            <select
              id="stockout-product"
              className="input mt-1 h-9"
              value={stockoutProductId}
              onChange={(e) => setStockoutProductId(e.target.value)}
              required
            >
              {activeProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name} ({p.unit})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="stockout-at" className="label">
              Waktu Habis (WIB, opsional)
            </label>
            <input
              id="stockout-at"
              type="datetime-local"
              className="input mt-1 h-9 tabular-nums"
              value={stockoutAt}
              onChange={(e) => setStockoutAt(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="stockout-notes" className="label">
              Catatan (opsional)
            </label>
            <textarea
              id="stockout-notes"
              rows={2}
              maxLength={300}
              className="input mt-1"
              placeholder="Mis. habis saat ramai jam makan siang..."
              value={stockoutNotes}
              onChange={(e) => setStockoutNotes(e.target.value)}
            />
          </div>
          <div
            className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              className="btn-outline"
              disabled={stockoutBusy}
              onClick={() => setStockoutOpen(false)}
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={stockoutBusy || !stockoutOutletId || !stockoutProductId}
            >
              {stockoutBusy ? "Menyimpan..." : "Simpan Laporan"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={restockOpen}
        onClose={() => !restockBusy && setRestockOpen(false)}
        title="Minta Tambahan Stok ke PRO"
        size="md"
      >
        <form onSubmit={handleSubmitRestock} className="space-y-3.5">
          {isAdmin && (
            <div>
              <label htmlFor="restock-outlet" className="label">
                Outlet Pemohon
              </label>
              <select
                id="restock-outlet"
                className="input mt-1 h-9"
                value={restockOutletId}
                onChange={(e) => setRestockOutletId(e.target.value)}
                required
              >
                {retailOutlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.code ? `${o.code} · ${o.name}` : o.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="restock-product" className="label">
              Produk
            </label>
            <select
              id="restock-product"
              className="input mt-1 h-9"
              value={restockProductId}
              onChange={(e) => setRestockProductId(e.target.value)}
              required
            >
              {activeProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name} ({p.unit})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label htmlFor="restock-qty" className="label">
                Qty Tambahan
              </label>
              <input
                id="restock-qty"
                type="number"
                inputMode="numeric"
                min={1}
                max={9999}
                className="input mt-1 h-9 tabular-nums"
                value={restockQty}
                onChange={(e) => setRestockQty(e.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="restock-date" className="label">
                Tanggal Butuh
              </label>
              <input
                id="restock-date"
                type="date"
                className="input mt-1 h-9"
                value={restockDate}
                onChange={(e) => setRestockDate(e.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="restock-session" className="label">
                Sesi
              </label>
              <select
                id="restock-session"
                className="input mt-1 h-9"
                value={restockSession}
                onChange={(e) =>
                  setRestockSession(
                    e.target.value === "afternoon" ? "afternoon" : "morning",
                  )
                }
              >
                <option value="morning">Sesi Pagi</option>
                <option value="afternoon">Sesi Sore</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="restock-notes" className="label">
              Catatan (opsional)
            </label>
            <textarea
              id="restock-notes"
              rows={2}
              maxLength={300}
              className="input mt-1"
              placeholder="Mis. ramai pesanan corporate siang ini..."
              value={restockNotes}
              onChange={(e) => setRestockNotes(e.target.value)}
            />
          </div>
          <div
            className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              className="btn-outline"
              disabled={restockBusy}
              onClick={() => setRestockOpen(false)}
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={restockBusy || !restockOutletId || !restockProductId}
            >
              {restockBusy ? "Mengirim..." : "Kirim Permintaan"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelReqTarget)}
        onClose={() => !reqActionBusyId && setCancelReqTarget(null)}
        onConfirm={() => {
          if (cancelReqTarget) {
            void handleUpdateRestockStatus(cancelReqTarget.id, "cancelled");
          }
        }}
        title="Batalkan Permintaan Stok"
        message={
          cancelReqTarget ? (
            <span>
              Batalkan permintaan{" "}
              <strong>
                {cancelReqTarget.sku} (+{cancelReqTarget.requestedQty}{" "}
                {cancelReqTarget.unit})
              </strong>{" "}
              untuk {cancelReqTarget.outletLabel}?
            </span>
          ) : null
        }
        confirmText="Ya, Batalkan"
        busy={Boolean(reqActionBusyId)}
        danger
      />
    </div>
  );
}
