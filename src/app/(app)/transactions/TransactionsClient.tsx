"use client";
import {
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { BackToTop } from "@/components/ui/BackToTop";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { FilterBar, type ActiveFilterChip } from "@/components/ui/FilterBar";
import {
  STANDARD_DATE_PRESETS,
  getDatePresetRange,
  isDatePresetActive,
  isDateRangeInvalid,
  type StandardDatePresetKey,
} from "@/lib/filterPresets";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { formatIDR } from "@/lib/utils";
import { toast } from "@/components/Toast";
import {
  clearDraft,
  isOrderDraftMeaningful,
  loadDraft,
  saveDraft,
} from "@/lib/formDraft";
import {
  Plus,
  Trash2,
  Pencil,
  Filter,
  AlertCircle,
  Loader2,
  FileSpreadsheet,
  Copy,
  Check,
} from "lucide-react";
import {
  createOrder,
  updateOrder,
  deleteOrder,
  syncOnlineOrderStockAction,
  type OrderSyncRpcResult,
} from "./actions";
import type { OrderSyncStatusRecord } from "./transactionData";
import { MerchantBadge } from "@/components/MerchantBadge";
import { getMerchantTheme } from "@/lib/merchantColors";
import { Combobox } from "@/components/ui/Combobox";
import {
  isoToWIBDisplay,
  isoToWIBLocalInput,
  todayWIBKey,
  daysAgoWIBKey,
} from "@/lib/date";
import {
  clearScopedFilterParams,
  copyPersistentUrlParams,
  queryString,
  setScopedFilterParams,
} from "@/lib/urlParams";
import {
  EMPTY_TRANSACTION_SUMMARY,
  type TransactionGroup,
  type TransactionMerchant,
  type TransactionOption,
  type TransactionSummary,
  type TransactionVariant,
} from "./transactionData";
import {
  buildSaveAndNewResetState,
  calculateOrderTotals,
  formatNumberInput,
  getMerchantVariantPrice,
  isCreateOrderDirty,
  isEditOrderDirty,
  parseNumberInput,
  validateOrderFormInput,
  type EditOrderSnapshot,
  type OrderFormItem,
} from "./transactionFormUtils";
import { OrderFormBody } from "./OrderFormParts";

type Option = TransactionOption;
type Merchant = TransactionMerchant;
type Variant = TransactionVariant;
type Group = TransactionGroup;
type TransactionDatePreset = StandardDatePresetKey;
type TransactionFilter = {
  from: string;
  to: string;
  outlet: string;
  merchant: string;
  variant: string;
  q: string;
  is_fake: string;
  rangeWasReversed?: boolean;
};
type TransactionFilterKey =
  | "from"
  | "to"
  | "outlet"
  | "merchant"
  | "variant"
  | "q"
  | "is_fake";
const GROUPS_PER_LOAD = 12;
const ORDER_DRAFT_KEY = "rajaklana_draft_order_v1";
const ORDER_DRAFT_VERSION = 1;

type SavedOrderDraft = {
  outletId: string;
  orderNumber: string;
  merchantId: string;
  date: string;
  netIncome: string;
  isFake: boolean;
  isPreorder?: boolean;
  companyExpense: string;
  items: OrderFormItem[];
};
const VIRTUAL_CARD_STYLE = {
  contentVisibility: "auto",
  containIntrinsicSize: "240px",
} satisfies CSSProperties;

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    setIsDesktop(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return isDesktop;
}

function toastStockSyncFeedback(
  stockSync: OrderSyncRpcResult | null | undefined,
  stockSyncError?: string,
) {
  if (stockSyncError) {
    toast(`Transaksi tersimpan, tapi sinkronisasi stok gagal: ${stockSyncError}`, "info");
    return;
  }
  if (!stockSync) return;
  if (stockSync.status === "pending_stock") {
    const skus = (stockSync.missing_items ?? []).map((it) => it.sku).join(", ");
    toast(
      `Stok outlet belum cukup (${skus || "varian terkait"}). Order ditandai "Belum potong stok".`,
      "info",
    );
  } else if (stockSync.status === "partial") {
    const skus = (stockSync.missing_items ?? []).map((it) => it.sku).join(", ");
    toast(
      `Sebagian item terpotong. Stok kurang untuk: ${skus || "sebagian item"}.`,
      "info",
    );
  }
}

export function TransactionsClient({
  role,
  myOutletId,
  outlets,
  merchants,
  variants,
  initialGroups,
  initialSyncMap = {},
  inventoryEnabled = true,
  initialNextOffset,
  initialHasMore,
  summary,
  filter,
  loadError,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  merchants: Merchant[];
  variants: Variant[];
  initialGroups: Group[];
  initialSyncMap?: Record<string, OrderSyncStatusRecord>;
  inventoryEnabled?: boolean;
  initialNextOffset: number;
  initialHasMore: boolean;
  summary: TransactionSummary;
  filter: TransactionFilter;
  loadError?: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const addTransactionButtonRef = useRef<HTMLButtonElement>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);
  const [openCreate, setOpenCreate] = useState(false);
  const [createModalKey, setCreateModalKey] = useState(0);
  const [createFormDirty, setCreateFormDirty] = useState(false);
  const [confirmCloseCreate, setConfirmCloseCreate] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Group | null>(null);
  const [editFormDirty, setEditFormDirty] = useState(false);
  const [confirmCloseEdit, setConfirmCloseEdit] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
  const [syncMap, setSyncMap] = useState<Record<string, OrderSyncStatusRecord>>(
    initialSyncMap,
  );
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [filterPending, startFilterTransition] = useTransition();
  const [deletePending, startDelete] = useTransition();
  const [deletingOrder, setDeletingOrder] = useState<Group | null>(null);
  const [draftFilter, setDraftFilter] = useState<TransactionFilter>({
    from: filter.from,
    to: filter.to,
    outlet: filter.outlet,
    merchant: filter.merchant,
    variant: filter.variant,
    q: filter.q,
    is_fake: filter.is_fake,
  });
  const [groups, setGroups] = useState<Group[]>(initialGroups);
  const [nextOffset, setNextOffset] = useState(initialNextOffset);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [showFloatingFilter, setShowFloatingFilter] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const isDesktop = useIsDesktop();
  const outletOptions = useMemo(
    () => outlets.map((o) => ({ value: o.id, label: o.name })),
    [outlets],
  );
  const merchantOptions = useMemo(
    () => merchants.map((m) => ({ value: m.id, label: m.name })),
    [merchants],
  );
  const filterVariantOptions = useMemo(
    () =>
      variants.map((v) => ({
        value: v.id,
        label: v.name,
        hint: getVariantHint(v, draftFilter.merchant),
      })),
    [variants, draftFilter.merchant],
  );

  // Filter hidup di query string agar URL bisa dibagikan dan tidak perlu cookie.

  useEffect(() => {
    setDraftFilter({
      from: filter.from,
      to: filter.to,
      outlet: filter.outlet,
      merchant: filter.merchant,
      variant: filter.variant,
      q: filter.q,
      is_fake: filter.is_fake,
    });
  }, [
    filter.from,
    filter.to,
    filter.outlet,
    filter.merchant,
    filter.variant,
    filter.q,
    filter.is_fake,
  ]);

  const buildFilterParams = useCallback((nextFilter: TransactionFilter) => {
    const next = new URLSearchParams();
    copyPersistentUrlParams(searchParams, next);
    next.set("from", nextFilter.from);
    next.set("to", nextFilter.to);
    if (nextFilter.outlet) next.set("outlet", nextFilter.outlet);
    if (nextFilter.merchant) next.set("merchant", nextFilter.merchant);
    if (nextFilter.variant) next.set("variant", nextFilter.variant);
    if (nextFilter.q) next.set("q", nextFilter.q);
    if (nextFilter.is_fake && nextFilter.is_fake !== "all") next.set("is_fake", nextFilter.is_fake);
    setScopedFilterParams("transactions", next, {
      from: nextFilter.from,
      to: nextFilter.to,
      outlet: nextFilter.outlet,
      merchant: nextFilter.merchant,
      variant: nextFilter.variant,
      q: nextFilter.q,
      is_fake: nextFilter.is_fake,
    });
    return next;
  }, [searchParams]);
  function setDraftParam(key: TransactionFilterKey, value: string) {
    setDraftFilter((current) => ({ ...current, [key]: value }));
  }
  function applyFilter(nextFilter = draftFilter) {
    const next = buildFilterParams(nextFilter);
    startFilterTransition(() =>
      router.push(`/transactions${queryString(next)}`),
    );
  }
  async function exportExcel() {
    setIsExporting(true);
    try {
      const params = new URLSearchParams({
        from: filter.from,
        to: filter.to,
        is_fake: filter.is_fake,
      });
      if (filter.outlet) params.set("outlet", filter.outlet);
      if (filter.merchant) params.set("merchant", filter.merchant);
      if (filter.variant) params.set("variant", filter.variant);
      if (filter.q) params.set("q", filter.q);

      const response = await fetch(
        `/api/transactions/export?${params.toString()}`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        let message = "Gagal export";
        try {
          const payload = await response.json();
          if (payload?.error) message = payload.error;
        } catch {
          // abaikan jika body bukan JSON
        }
        throw new Error(message);
      }
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition");
      const match = disposition?.match(/filename="?([^";]+)"?/);
      const filename =
        match?.[1] ?? `transaksi_${filter.from}_to_${filter.to}.xlsx`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast("Export berhasil", "success");
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "Gagal export",
        "error",
      );
    } finally {
      setIsExporting(false);
    }
  }
  function isPresetActive(preset: TransactionDatePreset) {
    return isDatePresetActive(filter, preset);
  }

  function setRangePreset(preset: TransactionDatePreset) {
    const range = getDatePresetRange(preset);
    const nextFilter = { ...filter, from: range.from, to: range.to };
    setDraftFilter(nextFilter);
    applyFilter(nextFilter);
  }
  function clearFilter() {
    const next = new URLSearchParams();
    copyPersistentUrlParams(searchParams, next);
    clearScopedFilterParams("transactions", next);
    startFilterTransition(() =>
      router.push(`/transactions${queryString(next)}`),
    );
    setDraftFilter({
      from: daysAgoWIBKey(6),
      to: todayWIBKey(),
      outlet: "",
      merchant: "",
      variant: "",
      q: "",
      is_fake: "all",
    });
  }

  const hasActiveFilter =
    filter.from !== daysAgoWIBKey(6) ||
    filter.to !== todayWIBKey() ||
    !!filter.outlet ||
    !!filter.merchant ||
    !!filter.variant ||
    !!filter.q ||
    (filter.is_fake !== "all" && !!filter.is_fake);
  const activeExtraFilterCount = [
    Boolean(filter.outlet),
    Boolean(filter.merchant),
    Boolean(filter.variant),
    Boolean(filter.q),
    filter.is_fake !== "all" && Boolean(filter.is_fake),
  ].filter(Boolean).length;
  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet ||
    draftFilter.merchant !== filter.merchant ||
    draftFilter.variant !== filter.variant ||
    draftFilter.q !== filter.q ||
    draftFilter.is_fake !== filter.is_fake;
  const showResetFilter = hasActiveFilter || hasDraftChanges;

  useEffect(() => {
    setGroups(initialGroups);
    setSyncMap(initialSyncMap);
    setNextOffset(initialNextOffset);
    setHasMore(initialHasMore);
    setIsLoadingMore(false);
  }, [
    initialGroups,
    initialSyncMap,
    initialNextOffset,
    initialHasMore,
    filter.from,
    filter.to,
    filter.outlet,
    filter.merchant,
    filter.variant,
    filter.q,
    filter.is_fake,
  ]);

  const totals = summary ?? EMPTY_TRANSACTION_SUMMARY;

  const loadMoreOrders = useCallback(async () => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    const params = buildFilterParams(filter);
    params.set("offset", String(nextOffset));
    params.set("limit", String(GROUPS_PER_LOAD));

    try {
      const response = await fetch(`/api/transactions/orders?${params}`, {
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error ?? "Gagal memuat data");

      setGroups((current) => [...current, ...(payload.groups ?? [])]);
      if (payload.syncMap && typeof payload.syncMap === "object") {
        setSyncMap((current) => ({ ...current, ...payload.syncMap }));
      }
      setNextOffset(Number(payload.nextOffset ?? nextOffset));
      setHasMore(Boolean(payload.hasMore));
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : "Gagal memuat transaksi berikutnya",
        "error",
      );
    } finally {
      setIsLoadingMore(false);
    }
  }, [buildFilterParams, filter, hasMore, isLoadingMore, nextOffset]);

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !hasMore || isLoadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMoreOrders();
        }
      },
      { rootMargin: "320px 0px" },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, loadMoreOrders]);

  useEffect(() => {
    function onScroll() {
      setShowFloatingFilter(window.scrollY > 520);
    }

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  async function copyOrderNumber(orderId: string, orderNumber: string) {
    try {
      await navigator.clipboard.writeText(orderNumber);
      setCopiedOrderId(orderId);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedOrderId(null);
        copyTimerRef.current = null;
      }, 1500);
      toast(`Nomor pesanan ${orderNumber} disalin`, "success");
    } catch {
      toast("Gagal menyalin nomor pesanan", "error");
    }
  }

  async function handleSyncOrderStock(orderId: string) {
    if (syncingOrderId) return;
    setSyncingOrderId(orderId);
    const res = await syncOnlineOrderStockAction(orderId);
    setSyncingOrderId(null);
    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    const sync = res.stockSync;
    if (sync && sync.status !== "voided") {
      setSyncMap((prev) => ({
        ...prev,
        [orderId]: {
          order_id: orderId,
          status: sync.status as OrderSyncStatusRecord["status"],
          inv_sale_id: sync.inv_sale_id ?? null,
          missing_items: sync.missing_items ?? [],
        },
      }));
    }
    if (sync?.status === "synced") {
      toast("Stok outlet berhasil dipotong otomatis.", "success");
    } else if (sync?.status === "pending_stock" || sync?.status === "partial") {
      toastStockSyncFeedback(sync);
    } else {
      toast("Status stok transaksi diperbarui.", "info");
    }
    router.refresh();
  }

  async function onConfirmDeleteOrder() {
    if (!deletingOrder) return;
    startDelete(async () => {
      const res = await deleteOrder(deletingOrder.order_id);
      if ((res as any)?.error) toast((res as any).error, "error");
      else {
        toast("Transaksi dihapus", "success");
        setDeletingOrder(null);
      }
    });
  }
  function closeCreateModalAndFocusAddButton() {
    setConfirmCloseCreate(false);
    setCreateFormDirty(false);
    setOpenCreate(false);
    requestAnimationFrame(() => {
      addTransactionButtonRef.current?.focus();
    });
  }
  function scrollToFilterBar() {
    setMobileFilterOpen(true);
    filterBarRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Transaksi</h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Catat, pantau, dan ekspor seluruh pesanan penjualan online per outlet.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton />
          <button
            className="btn-outline"
            onClick={exportExcel}
            disabled={isExporting}
          >
            {isExporting ? (
              <Loader2 size={16} className="motion-safe:animate-spin" />
            ) : (
              <FileSpreadsheet size={16} />
            )}
            {isExporting ? "Mengekspor..." : "Export Excel"}
          </button>
          <button
            ref={addTransactionButtonRef}
            className="btn-primary"
            onClick={() => {
              setCreateFormDirty(false);
              setCreateModalKey((k) => k + 1);
              setOpenCreate(true);
            }}
          >
            <Plus size={16} /> Tambah Transaksi
          </button>
        </div>
      </div>

      {/* FILTER BAR */}
      <div ref={filterBarRef} className="scroll-mt-4">
        <FilterBar
          title="Filter"
          from={filter.from}
          to={filter.to}
          presets={STANDARD_DATE_PRESETS}
          isPresetActive={isPresetActive}
          onSelectPreset={setRangePreset}
          activeCount={activeExtraFilterCount}
          activeChips={[
            ...(role === "super_admin" && filter.outlet
              ? [
                  {
                    key: "outlet",
                    label: "Outlet",
                    value:
                      outlets.find((o) => o.id === filter.outlet)?.name ??
                      "Terpilih",
                    onRemove: () => {
                      const nextFilter = { ...filter, outlet: "" };
                      setDraftFilter(nextFilter);
                      applyFilter(nextFilter);
                    },
                  },
                ]
              : []),
            ...(filter.merchant
              ? [
                  {
                    key: "merchant",
                    label: "Merchant",
                    value:
                      merchants.find((m) => m.id === filter.merchant)?.name ??
                      "Terpilih",
                    onRemove: () => {
                      const nextFilter = { ...filter, merchant: "" };
                      setDraftFilter(nextFilter);
                      applyFilter(nextFilter);
                    },
                  },
                ]
              : []),
            ...(filter.variant
              ? [
                  {
                    key: "variant",
                    label: "Varian",
                    value:
                      variants.find((v) => v.id === filter.variant)?.name ??
                      "Terpilih",
                    onRemove: () => {
                      const nextFilter = { ...filter, variant: "" };
                      setDraftFilter(nextFilter);
                      applyFilter(nextFilter);
                    },
                  },
                ]
              : []),
            ...(filter.is_fake && filter.is_fake !== "all"
              ? [
                  {
                    key: "is_fake",
                    label: "Status",
                    value: filter.is_fake === "fake" ? "Fake Order" : "Normal",
                    onRemove: () => {
                      const nextFilter = { ...filter, is_fake: "all" };
                      setDraftFilter(nextFilter);
                      applyFilter(nextFilter);
                    },
                  },
                ]
              : []),
            ...(filter.q
              ? [
                  {
                    key: "q",
                    label: "Cari",
                    value: filter.q,
                    onRemove: () => {
                      const nextFilter = { ...filter, q: "" };
                      setDraftFilter(nextFilter);
                      applyFilter(nextFilter);
                    },
                  },
                ]
              : []),
          ] satisfies ActiveFilterChip[]}
          hasDraftChanges={hasDraftChanges}
          showReset={showResetFilter}
          loading={filterPending}
          applyDisabled={isDateRangeInvalid(draftFilter.from, draftFilter.to)}
          onApply={() => applyFilter()}
          onReset={clearFilter}
          mobileOpen={mobileFilterOpen}
          onMobileOpenChange={setMobileFilterOpen}
          extraHeaderBadge={
            filter.rangeWasReversed ? (
              <span className="badge">Rentang tanggal disesuaikan</span>
            ) : undefined
          }
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            <DateRangePicker
              from={draftFilter.from}
              to={draftFilter.to}
              onFromChange={(val) => setDraftParam("from", val)}
              onToChange={(val) => setDraftParam("to", val)}
            />
            {role === "super_admin" && (
              <div>
                <label htmlFor="tx-filter-outlet" className="label">Outlet</label>
                <Combobox
                  id="tx-filter-outlet"
                  options={outletOptions}
                  value={draftFilter.outlet}
                  onChange={(v) => setDraftParam("outlet", v)}
                  placeholder="Semua"
                  clearable
                />
              </div>
            )}
            <div>
              <label htmlFor="tx-filter-merchant" className="label">Merchant</label>
              <Combobox
                id="tx-filter-merchant"
                options={merchantOptions}
                value={draftFilter.merchant}
                onChange={(v) => setDraftParam("merchant", v)}
                placeholder="Semua"
                clearable
              />
            </div>
            <div>
              <label htmlFor="tx-filter-variant" className="label">Varian</label>
              <Combobox
                id="tx-filter-variant"
                options={filterVariantOptions}
                value={draftFilter.variant}
                onChange={(v) => setDraftParam("variant", v)}
                placeholder="Semua"
                clearable
              />
            </div>
            <div>
              <label htmlFor="tx-filter-status" className="label">Status</label>
              <select
                id="tx-filter-status"
                className="input"
                value={draftFilter.is_fake}
                onChange={(e) => setDraftParam("is_fake", e.target.value)}
              >
                <option value="all">Semua</option>
                <option value="normal">Normal</option>
                <option value="fake">Fake Order</option>
              </select>
            </div>
            <div>
              <label htmlFor="tx-filter-search" className="label">Cari</label>
              <input
                id="tx-filter-search"
                type="text"
                className="input"
                placeholder="no. pesanan / produk / outlet..."
                value={draftFilter.q}
                onChange={(e) => setDraftParam("q", e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    applyFilter();
                  }
                }}
              />
            </div>
          </div>
        </FilterBar>
      </div>

      {/* SUMMARY */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        <Stat
          title="Transaksi"
          value={`${totals.orderCount.toLocaleString("id-ID")} order`}
          sub={`${totals.qty.toLocaleString("id-ID")} QTY`}
          tone="indigo"
        />
        <Stat title="Total Omset" value={formatIDR(totals.gross)} tone="sky" />
        <Stat
          title="Potongan/Komisi"
          value={formatIDR(totals.fee)}
          sub={formatPercent(feePercent(totals.fee, totals.gross))}
          tone="amber"
        />
        <Stat title="Pendapatan Bersih" value={formatIDR(totals.net)} tone="emerald" />
        {role !== "kasir" && (
          <Stat
            title="Profit Bersih (vs HPP)"
            value={formatIDR(totals.cleanProfit)}
            sub={`HPP: ${formatIDR(totals.hpp)}`}
            tone="indigo"
          />
        )}
      </div>

      <div className="space-y-3">
        {loadError && (
          <ErrorState
            title="Gagal memuat transaksi"
            message={loadError}
            onRetry={() => router.refresh()}
          />
        )}
        {groups.map((g) => {
          const theme = getMerchantTheme(g.merchant, g.merchantColor);
          return (
            <div
              key={g.order_id}
              className="card relative overflow-hidden p-3 sm:p-4"
              style={{
                ...VIRTUAL_CARD_STYLE,
                borderColor: "var(--border)",
                backgroundColor: "var(--card)",
                boxShadow: "0 1px 2px rgba(15, 23, 42, 0.06)",
              }}
            >
              <div
                className="pointer-events-none absolute inset-y-0 left-0 w-2"
                style={{ backgroundColor: theme.bg }}
              />
              <div
                className="flex flex-col gap-2 mb-3 rounded-xl px-3 py-2.5"
                style={{
                  backgroundColor: `color-mix(in srgb, ${theme.bg} 7%, var(--card))`,
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="text-base sm:text-lg font-bold leading-tight truncate text-slate-950 dark:text-white">
                      {g.outlet}
                    </div>
                    <div className="text-xs sm:text-sm flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-700 dark:text-slate-300">
                      <span className="tabular-nums">{isoToWIBDisplay(g.date)}</span>
                      {g.orderNumber && (
                        <button
                          type="button"
                          onClick={() =>
                            copyOrderNumber(g.order_id, g.orderNumber!)
                          }
                          title="Salin nomor pesanan"
                          aria-label={`Salin nomor pesanan ${g.orderNumber}`}
                          className="badge inline-flex items-center gap-1 tabular-nums transition hover:bg-slate-200/80 dark:hover:bg-slate-700/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
                        >
                          <span>No. {g.orderNumber}</span>
                          {copiedOrderId === g.order_id ? (
                            <Check
                              size={11}
                              className="text-emerald-600 dark:text-emerald-400"
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy
                              size={11}
                              className="opacity-70"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      )}
                      {g.is_fake && (
                        <span className="badge border-red-200 bg-red-100 text-red-800 dark:border-red-900/30 dark:bg-red-900/40 dark:text-red-200">
                          Fake Order
                        </span>
                      )}
                      {inventoryEnabled && !g.is_fake && g.is_preorder && (
                        <span className="badge border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/50 dark:text-sky-200">
                          PO / Corporate
                        </span>
                      )}
                      {inventoryEnabled &&
                        !g.is_fake &&
                        (syncMap[g.order_id]?.status === "pending_stock" ||
                          syncMap[g.order_id]?.status === "partial") && (
                          <span className="inline-flex flex-wrap items-center gap-1.5">
                            <span
                              className="badge border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200"
                              title={(syncMap[g.order_id]?.missing_items ?? [])
                                .map(
                                  (m) =>
                                    `${m.sku}: butuh ${m.needed}, stok ${m.available}`,
                                )
                                .join("; ")}
                            >
                              {syncMap[g.order_id]?.status === "partial"
                                ? "Potong sebagian"
                                : "Belum potong stok"}
                            </span>
                            <button
                              type="button"
                              disabled={syncingOrderId === g.order_id}
                              onClick={() => void handleSyncOrderStock(g.order_id)}
                              className="inline-flex h-6 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-50 disabled:opacity-50 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-950/40"
                            >
                              {syncingOrderId === g.order_id
                                ? "Menyinkronkan..."
                                : "Sinkronkan Stok"}
                            </button>
                          </span>
                        )}
                      <MerchantBadge
                        name={g.merchant}
                        color={g.merchantColor}
                        solid
                      />
                      <span className="badge tabular-nums">
                        {g.qty.toLocaleString("id-ID")} QTY
                      </span>
                      <span className="badge tabular-nums">
                        {g.rows.length.toLocaleString("id-ID")} item
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => {
                        setEditFormDirty(false);
                        setEditingOrder(g);
                      }}
                      title="Edit transaksi"
                      aria-label="Edit transaksi"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost text-red-600 dark:text-red-400"
                      onClick={() => setDeletingOrder(g)}
                      title="Hapus transaksi"
                      aria-label="Hapus transaksi"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm tabular-nums">
                  <span className="text-slate-700 dark:text-slate-300">
                    Omset:{" "}
                    <b className="font-bold text-slate-950 dark:text-white">
                      {formatIDR(g.gross)}
                    </b>
                  </span>
                  <span className="text-slate-700 dark:text-slate-300">
                    Potongan/Komisi:{" "}
                    <b className="font-bold text-slate-950 dark:text-white">
                      {formatIDR(g.fee)}
                    </b>{" "}
                    ({formatPercent(feePercent(g.fee, g.gross))})
                  </span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    Net: {formatIDR(g.net)}
                  </span>
                  {g.is_fake && (
                    <span className="font-bold text-red-700 dark:text-red-300">
                      Pengeluaran: {formatIDR(g.company_expense)} (Uang Hangus: {formatIDR(g.company_expense - g.net)})
                    </span>
                  )}
                </div>
              </div>
              {/* Mobile: list ringkas */}
              {(isDesktop === null || !isDesktop) && (
                <div className={isDesktop === null ? "sm:hidden space-y-2" : "space-y-2"}>
                  {g.rows.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl bg-slate-50/90 p-2.5 dark:bg-slate-800/45 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-medium truncate">
                          {r.product_variants?.name}
                        </div>
                        <div
                          className="text-xs mt-0.5 tabular-nums"
                          style={{ color: "var(--muted)" }}
                        >
                          {r.qty} × {formatIDR(r.initial_price)} ={" "}
                          <b>{formatIDR(r.qty * r.initial_price)}</b>
                        </div>
                        <div
                          className="text-xs tabular-nums"
                          style={{ color: "var(--muted)" }}
                        >
                          Potongan/Komisi: {formatIDR(r.deduction_fee)} (
                          {formatPercent(
                            feePercent(r.deduction_fee, r.qty * r.initial_price),
                          )}
                          ) · Net:{" "}
                          <b className="text-emerald-700 dark:text-emerald-400">
                            {formatIDR(r.net_profit)}
                          </b>
                          {role !== "kasir" && !g.is_fake && r.total_hpp !== undefined && r.total_hpp > 0 && (
                            <>
                              {" · "}
                              <span className="font-medium text-emerald-600 dark:text-emerald-500">
                                Margin: {formatPercent(r.net_profit === 0 ? 0 : ((r.net_profit - r.total_hpp) / r.net_profit) * 100)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Desktop: tabel */}
              {(isDesktop === null || isDesktop) && (
                <div
                  className={
                    isDesktop === null
                      ? "hidden sm:block overflow-auto rounded-xl border"
                      : "overflow-auto rounded-xl border"
                  }
                  style={{ borderColor: "var(--border)" }}
                >
                  <table className="table">
                    <colgroup>
                      <col />
                      <col className="w-16" />
                      <col className="w-36" />
                      <col className="w-36" />
                      <col className="w-48" />
                      <col className="w-36" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>Produk</th>
                        <th className="text-right">Qty</th>
                        <th className="text-right">Harga</th>
                        <th className="text-right">Subtotal</th>
                        <th className="text-right">Potongan/Komisi</th>
                        <th className="text-right">Net</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.rows.map((r) => (
                        <tr key={r.id}>
                          <td className="font-medium text-slate-950 dark:text-white">
                            {r.product_variants?.name}
                          </td>
                          <td className="text-right text-slate-950 dark:text-white">
                            {r.qty}
                          </td>
                          <td className="text-right text-slate-950 dark:text-white">
                            {formatIDR(r.initial_price)}
                          </td>
                          <td className="text-right text-slate-950 dark:text-white">
                            {formatIDR(r.qty * r.initial_price)}
                          </td>
                          <td className="text-right">
                            <div className="text-slate-950 dark:text-white">
                              {formatIDR(r.deduction_fee)}
                            </div>
                            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                              {formatPercent(
                                feePercent(
                                  r.deduction_fee,
                                  r.qty * r.initial_price,
                                ),
                              )}
                            </div>
                          </td>
                          <td className="text-right">
                            <div className="font-extrabold text-slate-950 dark:text-white">
                              {formatIDR(r.net_profit)}
                            </div>
                            {role !== "kasir" && !g.is_fake && r.total_hpp !== undefined && r.total_hpp > 0 && (
                              <div className="text-xs font-medium text-emerald-600 dark:text-emerald-500 mt-0.5">
                                {formatPercent(r.net_profit === 0 ? 0 : ((r.net_profit - r.total_hpp) / r.net_profit) * 100)} Margin
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
        {!groups.length && !hasMore && !loadError && (
          <EmptyState
            title="Belum ada transaksi"
            description="Tidak ada transaksi pada rentang dan filter saat ini."
          />
        )}
        {hasMore && (
          <div
            ref={loadMoreRef}
            className="py-4 text-center text-sm"
            style={{ color: "var(--muted)" }}
          >
            {isLoadingMore
              ? "Memuat transaksi berikutnya..."
              : "Scroll untuk memuat transaksi berikutnya"}
          </div>
        )}
      </div>

      <Modal
        open={openCreate}
        onClose={() => {
          if (createFormDirty) {
            setConfirmCloseCreate(true);
          } else {
            setOpenCreate(false);
          }
        }}
        title="Tambah Transaksi"
        size="xl"
        bodyScroll={false}
      >
        <CreateOrderForm
          key={createModalKey}
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          merchants={merchants}
          variants={variants}
          inventoryEnabled={inventoryEnabled}
          onDirtyChange={setCreateFormDirty}
          onSavedContinue={() => router.refresh()}
          onDone={closeCreateModalAndFocusAddButton}
        />
      </Modal>

      <ConfirmDialog
        open={confirmCloseCreate}
        onClose={() => setConfirmCloseCreate(false)}
        onConfirm={() => {
          setConfirmCloseCreate(false);
          setCreateFormDirty(false);
          setOpenCreate(false);
        }}
        title="Tutup form tambah transaksi?"
        message="Isian yang belum disimpan tersimpan sementara sebagai draft di perangkat ini."
        confirmText="Tutup"
        cancelText="Lanjut Mengisi"
        danger={false}
      />

      <Modal
        open={!!editingOrder}
        onClose={() => {
          if (editFormDirty) {
            setConfirmCloseEdit(true);
          } else {
            setEditingOrder(null);
          }
        }}
        title="Edit Transaksi"
        size="xl"
        bodyScroll={false}
      >
        {editingOrder && (
          <EditOrderForm
            role={role}
            myOutletId={myOutletId}
            outlets={outlets}
            merchants={merchants}
            variants={variants}
            inventoryEnabled={inventoryEnabled}
            group={editingOrder}
            onDirtyChange={setEditFormDirty}
            onCancel={() => {
              if (editFormDirty) {
                setConfirmCloseEdit(true);
              } else {
                setEditingOrder(null);
              }
            }}
            onDone={() => {
              setEditFormDirty(false);
              setEditingOrder(null);
            }}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={confirmCloseEdit}
        onClose={() => setConfirmCloseEdit(false)}
        onConfirm={() => {
          setConfirmCloseEdit(false);
          setEditFormDirty(false);
          setEditingOrder(null);
        }}
        title="Buang perubahan transaksi?"
        message="Perubahan yang belum disimpan akan hilang jika jendela ditutup."
        confirmText="Buang Perubahan"
        cancelText="Lanjut Mengedit"
        danger={true}
      />

      <Modal
        open={!!deletingOrder}
        onClose={() => {
          if (!deletePending) setDeletingOrder(null);
        }}
        title="Hapus Transaksi"
        size="md"
      >
        {deletingOrder && (
          <div className="space-y-4">
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
              <div className="flex items-start gap-2">
                <AlertCircle size={18} className="mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <div className="font-semibold">
                    Transaksi ini akan dihapus permanen.
                  </div>
                  <div className="text-sm text-red-700 dark:text-red-300">
                    Semua item dalam card ini ikut terhapus dan tidak bisa
                    dikembalikan dari aplikasi.
                  </div>
                </div>
              </div>
            </div>

            <div
              className="rounded-xl border p-3 text-sm"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--bg)",
              }}
            >
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 tabular-nums">
                <div style={{ color: "var(--muted)" }}>Outlet</div>
                <div className="text-right font-medium">
                  {deletingOrder.outlet || "-"}
                </div>
                <div style={{ color: "var(--muted)" }}>Merchant</div>
                <div className="text-right font-medium">
                  {deletingOrder.merchant || "-"}
                </div>
                <div style={{ color: "var(--muted)" }}>No. Pesanan</div>
                <div className="text-right font-medium">
                  {deletingOrder.orderNumber || "-"}
                </div>
                <div style={{ color: "var(--muted)" }}>Item</div>
                <div className="text-right font-medium">
                  {deletingOrder.rows.length} baris
                </div>
                <div style={{ color: "var(--muted)" }}>Net</div>
                <div className="text-right font-bold">
                  {formatIDR(deletingOrder.net)}
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="btn-outline"
                onClick={() => setDeletingOrder(null)}
                disabled={deletePending}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn-primary bg-red-700 hover:bg-red-800"
                onClick={onConfirmDeleteOrder}
                disabled={deletePending}
              >
                {deletePending ? "Menghapus..." : "Hapus Transaksi"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {showFloatingFilter && (
        <div className="fixed bottom-[calc(6.25rem+env(safe-area-inset-bottom,0px))] right-4 lg:bottom-6 z-40 flex items-center gap-2 print:hidden">
          <BackToTop inline />
          <button
            type="button"
            className="inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
            style={{
              backgroundColor: "var(--card)",
              borderColor: "var(--border)",
              color: "var(--fg)",
              boxShadow: "var(--shadow-popover)",
            }}
            onClick={scrollToFilterBar}
          >
            <Filter size={16} aria-hidden="true" />
            Filter
          </button>
        </div>
      )}
    </div>
  );
}

/* ============================================================
 * Create form: multi-varian dengan 1 nominal pendapatan bersih
 * ============================================================ */

function formatPercent(value: number) {
  return `${value.toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;
}

function feePercent(fee: number, gross: number) {
  return gross > 0 ? (fee / gross) * 100 : 0;
}

function getVariantHint(variant: Variant, merchantId: string) {
  const merchantPrice = variant.product_variant_prices?.find(
    (price) => price.food_merchant_id === merchantId,
  );
  const price = Number(merchantPrice?.price ?? variant.base_price);
  return merchantPrice ? formatIDR(price) : `${formatIDR(price)} default`;
}

function CreateOrderForm({
  role,
  myOutletId,
  outlets,
  merchants,
  variants,
  inventoryEnabled = true,
  onDirtyChange,
  onSavedContinue,
  onDone,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  merchants: Option[];
  variants: Variant[];
  inventoryEnabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onSavedContinue?: () => void;
  onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const [pendingMode, setPendingMode] = useState<"close" | "continue" | null>(
    null,
  );
  const [outletId, setOutletId] = useState<string>(
    role === "kasir" ? (myOutletId ?? "") : "",
  );
  const [orderNumber, setOrderNumber] = useState("");
  const [merchantId, setMerchantId] = useState<string>("");
  const [date, setDate] = useState<string>(() =>
    isoToWIBLocalInput(new Date().toISOString()),
  );
  const [netIncome, setNetIncome] = useState<string>("");
  const [isFake, setIsFake] = useState(false);
  const [isPreorder, setIsPreorder] = useState(false);
  const [companyExpense, setCompanyExpense] = useState<string>("");
  const [items, setItems] = useState<OrderFormItem[]>([
    { key: 1, product_variant_id: "", qty: 1, initial_price: "" },
  ]);
  const [retainedMerchantId, setRetainedMerchantId] = useState<string | null>(
    null,
  );
  const [savedSessionCount, setSavedSessionCount] = useState(0);
  const orderNumberInputRef = useRef<HTMLInputElement>(null);
  const [restorableDraft, setRestorableDraft] = useState<{
    data: SavedOrderDraft;
    savedAt: number;
  } | null>(null);
  const [draftChecked, setDraftChecked] = useState(false);

  const isDirty = useMemo(
    () =>
      isCreateOrderDirty(
        {
          orderNumber,
          merchantId,
          netIncome,
          companyExpense,
          isPreorder: inventoryEnabled ? isPreorder : false,
          items,
        },
        retainedMerchantId,
      ),
    [orderNumber, merchantId, netIncome, companyExpense, inventoryEnabled, isPreorder, items, retainedMerchantId],
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    const loaded = loadDraft<SavedOrderDraft>(
      ORDER_DRAFT_KEY,
      ORDER_DRAFT_VERSION,
    );
    if (loaded?.data && isOrderDraftMeaningful(loaded.data)) {
      setRestorableDraft(loaded);
    }
    setDraftChecked(true);
  }, []);

  useEffect(() => {
    if (!draftChecked || restorableDraft) return;
    if (!isDirty) return;
    const timer = window.setTimeout(() => {
      saveDraft<SavedOrderDraft>(ORDER_DRAFT_KEY, ORDER_DRAFT_VERSION, {
        outletId,
        orderNumber,
        merchantId,
        date,
        netIncome,
        isFake,
        isPreorder,
        companyExpense,
        items,
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    draftChecked,
    restorableDraft,
    isDirty,
    outletId,
    orderNumber,
    merchantId,
    date,
    netIncome,
    isFake,
    isPreorder,
    companyExpense,
    items,
  ]);

  function restoreOrderDraft() {
    if (!restorableDraft) return;
    const d = restorableDraft.data;
    if (role !== "kasir" && d.outletId) setOutletId(d.outletId);
    setOrderNumber(d.orderNumber ?? "");
    setMerchantId(d.merchantId ?? "");
    if (d.date) setDate(d.date);
    setNetIncome(d.netIncome ?? "");
    setIsFake(Boolean(d.isFake));
    setIsPreorder(inventoryEnabled && Boolean(d.isPreorder));
    setCompanyExpense(d.companyExpense ?? "");
    if (Array.isArray(d.items) && d.items.length > 0) {
      setItems(
        d.items.map((it, idx) => ({
          key: typeof it.key === "number" ? it.key : idx + 1,
          product_variant_id: it.product_variant_id ?? "",
          qty: Number(it.qty) >= 1 ? Number(it.qty) : 1,
          initial_price: it.initial_price ?? "",
        })),
      );
    }
    setRestorableDraft(null);
    toast("Draft transaksi dipulihkan", "info");
  }

  function discardOrderDraft() {
    clearDraft(ORDER_DRAFT_KEY);
    setRestorableDraft(null);
  }
  const variantOptions = useMemo(
    () =>
      variants.map((v) => ({
        value: v.id,
        label: v.name,
        hint: getVariantHint(v, merchantId),
      })),
    [variants, merchantId],
  );

  function setItem(i: number, patch: Partial<OrderFormItem>) {
    setItems((prev) =>
      prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)),
    );
  }
  function addItem() {
    setItems((p) => [
      ...p,
      { key: Date.now(), product_variant_id: "", qty: 1, initial_price: "" },
    ]);
  }
  function removeItem(i: number) {
    setItems((p) => (p.length === 1 ? p : p.filter((_, idx) => idx !== i)));
  }
  function onMerchantChange(id: string) {
    setMerchantId(id);
    setItems((current) =>
      current.map((item) => {
        if (!item.product_variant_id) return item;
        return {
          ...item,
          initial_price: formatNumberInput(
            getMerchantVariantPrice(variants, item.product_variant_id, id),
          ),
        };
      }),
    );
  }
  function onVariantChange(i: number, id: string) {
    const price = id ? getMerchantVariantPrice(variants, id, merchantId) : 0;
    setItem(i, {
      product_variant_id: id,
      initial_price: id ? formatNumberInput(price) : "",
    });
  }

  const totals = useMemo(
    () => calculateOrderTotals(items, netIncome, companyExpense),
    [items, netIncome, companyExpense],
  );

  function submitOrder(mode: "close" | "continue") {
    const validated = validateOrderFormInput({
      outletId,
      merchantId,
      date,
      netIncome,
      isFake,
      companyExpense,
      items,
    });
    if (!validated.valid) {
      toast(validated.error, "error");
      return;
    }

    setPendingMode(mode);
    start(async () => {
      try {
        const res = await createOrder({
          outlet_id: outletId,
          order_number: orderNumber,
          food_merchant_id: merchantId,
          transaction_date: date,
          deduction_fee: validated.fee,
          is_fake: isFake,
          is_preorder: inventoryEnabled && !isFake ? isPreorder : false,
          company_expense: validated.companyExpense,
          items: items.map((it) => ({
            product_variant_id: it.product_variant_id,
            qty: it.qty,
            initial_price: parseNumberInput(it.initial_price),
          })),
        });
        if ((res as any)?.error) {
          toast((res as any).error, "error");
          return;
        }
        clearDraft(ORDER_DRAFT_KEY);
        if (mode === "continue") {
          const next = buildSaveAndNewResetState(
            { outletId, merchantId, date },
            Date.now(),
          );
          setOrderNumber(next.orderNumber);
          setNetIncome(next.netIncome);
          setIsFake(next.isFake);
          setIsPreorder(Boolean(next.isPreorder));
          setCompanyExpense(next.companyExpense);
          setItems(next.items);
          setRetainedMerchantId(next.merchantId || null);
          setSavedSessionCount((c) => c + 1);
          onDirtyChange?.(false);
          onSavedContinue?.();
          toast("Transaksi tersimpan — siap input berikutnya", "success");
          if (inventoryEnabled && "stockSync" in res) {
            toastStockSyncFeedback(res.stockSync, res.stockSyncError);
          }
          requestAnimationFrame(() => orderNumberInputRef.current?.focus());
          return;
        }
        onDirtyChange?.(false);
        toast("Transaksi tersimpan", "success");
        if (inventoryEnabled && "stockSync" in res) {
          toastStockSyncFeedback(res.stockSync, res.stockSyncError);
        }
        onDone();
      } finally {
        setPendingMode(null);
      }
    });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitOrder("close");
  }

  const topBanner =
    savedSessionCount > 0 || restorableDraft ? (
      <div className="space-y-2">
        {savedSessionCount > 0 && (
          <div
            className="flex items-center gap-2 rounded-xl bg-emerald-50/90 px-3 py-2 text-xs font-medium text-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-200"
            role="status"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-emerald-500"
              aria-hidden="true"
            />
            <span className="tabular-nums">
              Tersimpan di sesi ini: {savedSessionCount} transaksi
            </span>
          </div>
        )}
        {restorableDraft && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50/90 px-3 py-2.5 text-xs text-amber-900 dark:bg-amber-950/35 dark:text-amber-200">
            <span>
              Ditemukan draft transaksi tersimpan (
              {isoToWIBDisplay(new Date(restorableDraft.savedAt).toISOString())}{" "}
              WIB). Pulihkan draft?
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="btn-outline h-8 px-2.5 text-xs"
                onClick={discardOrderDraft}
              >
                Hapus Draft
              </button>
              <button
                type="button"
                className="btn-primary h-8 px-2.5 text-xs"
                onClick={restoreOrderDraft}
              >
                Pulihkan Draft
              </button>
            </div>
          </div>
        )}
      </div>
    ) : null;

  return (
    <OrderFormBody
      mode="create"
      idPrefix="create-order"
      role={role}
      myOutletId={myOutletId}
      outlets={outlets}
      merchants={merchants}
      variantOptions={variantOptions}
      outletId={outletId}
      onOutletChange={setOutletId}
      orderNumber={orderNumber}
      onOrderNumberChange={setOrderNumber}
      orderNumberInputRef={orderNumberInputRef}
      merchantId={merchantId}
      onMerchantChange={onMerchantChange}
      date={date}
      onDateChange={setDate}
      items={items}
      onAddItem={addItem}
      onRemoveItem={removeItem}
      onVariantChange={onVariantChange}
      onQtyChange={(i, qty) => setItem(i, { qty })}
      onPriceChange={(i, value) => setItem(i, { initial_price: value })}
      netIncome={netIncome}
      onNetIncomeChange={setNetIncome}
      isFake={isFake}
      onToggleFake={setIsFake}
      isPreorder={isPreorder}
      onTogglePreorder={inventoryEnabled ? setIsPreorder : undefined}
      companyExpense={companyExpense}
      onCompanyExpenseChange={setCompanyExpense}
      totals={totals}
      pending={pending}
      pendingMode={pendingMode}
      topBanner={topBanner}
      onSubmit={onSubmit}
      onSaveAndContinue={() => submitOrder("continue")}
    />
  );
}

/* ============================================================
 * Edit form: 1 order penuh dengan input pendapatan bersih
 * ============================================================ */
function EditOrderForm({
  role,
  myOutletId,
  outlets,
  merchants,
  variants,
  inventoryEnabled = true,
  group,
  onDirtyChange,
  onCancel,
  onDone,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  merchants: Option[];
  variants: Variant[];
  inventoryEnabled?: boolean;
  group: Group;
  onDirtyChange?: (dirty: boolean) => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const initialSnapshot = useMemo<EditOrderSnapshot>(() => {
    const firstRow = group.rows[0];
    return {
      outletId:
        role === "kasir" ? (myOutletId ?? "") : (firstRow?.outlet_id ?? ""),
      orderNumber: group.orderNumber ?? "",
      merchantId: firstRow?.food_merchant_id ?? "",
      date: isoToWIBLocalInput(group.date),
      netIncome: formatNumberInput(group.net),
      isFake: group.is_fake ?? false,
      isPreorder: group.is_preorder ?? false,
      companyExpense: formatNumberInput(group.company_expense || 0),
      items: group.rows.map((row) => ({
        product_variant_id: row.product_variant_id,
        qty: row.qty,
        initial_price: formatNumberInput(row.initial_price),
      })),
    };
  }, [group, role, myOutletId]);
  const [pending, start] = useTransition();
  const [outletId, setOutletId] = useState<string>(initialSnapshot.outletId);
  const [orderNumber, setOrderNumber] = useState(initialSnapshot.orderNumber);
  const [merchantId, setMerchantId] = useState<string>(
    initialSnapshot.merchantId,
  );
  const [date, setDate] = useState<string>(initialSnapshot.date);
  const [netIncome, setNetIncome] = useState<string>(initialSnapshot.netIncome);
  const [isFake, setIsFake] = useState(initialSnapshot.isFake);
  const [isPreorder, setIsPreorder] = useState(Boolean(initialSnapshot.isPreorder));
  const [companyExpense, setCompanyExpense] = useState<string>(
    initialSnapshot.companyExpense,
  );
  const [items, setItems] = useState<OrderFormItem[]>(() =>
    group.rows.map((row, index) => ({
      key: index + 1,
      id: row.id,
      product_variant_id: row.product_variant_id,
      qty: row.qty,
      initial_price: formatNumberInput(row.initial_price),
    })),
  );
  const isDirty = useMemo(
    () =>
      isEditOrderDirty(initialSnapshot, {
        outletId,
        orderNumber,
        merchantId,
        date,
        netIncome,
        isFake,
        isPreorder: inventoryEnabled
          ? isPreorder
          : Boolean(initialSnapshot.isPreorder),
        companyExpense,
        items: items.map((item) => ({
          product_variant_id: item.product_variant_id,
          qty: item.qty,
          initial_price: item.initial_price,
        })),
      }),
    [
      initialSnapshot,
      outletId,
      orderNumber,
      merchantId,
      date,
      netIncome,
      isFake,
      inventoryEnabled,
      isPreorder,
      companyExpense,
      items,
    ],
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const variantOptions = useMemo(
    () =>
      variants.map((v) => ({
        value: v.id,
        label: v.name,
        hint: getVariantHint(v, merchantId),
      })),
    [variants, merchantId],
  );

  function setItem(i: number, patch: Partial<OrderFormItem>) {
    setItems((prev) =>
      prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)),
    );
  }
  function addItem() {
    setItems((p) => [
      ...p,
      { key: Date.now(), product_variant_id: "", qty: 1, initial_price: "" },
    ]);
  }
  function removeItem(i: number) {
    setItems((p) => (p.length === 1 ? p : p.filter((_, idx) => idx !== i)));
  }
  function onMerchantChange(id: string) {
    setMerchantId(id);
    setItems((current) =>
      current.map((item) => {
        if (!item.product_variant_id) return item;
        return {
          ...item,
          initial_price: formatNumberInput(
            getMerchantVariantPrice(variants, item.product_variant_id, id),
          ),
        };
      }),
    );
  }
  function onVariantChange(i: number, id: string) {
    const price = id ? getMerchantVariantPrice(variants, id, merchantId) : 0;
    setItem(i, {
      product_variant_id: id,
      initial_price: id ? formatNumberInput(price) : "",
    });
  }

  const totals = useMemo(
    () => calculateOrderTotals(items, netIncome, companyExpense),
    [items, netIncome, companyExpense],
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validated = validateOrderFormInput({
      outletId,
      merchantId,
      date,
      netIncome,
      isFake,
      companyExpense,
      items,
    });
    if (!validated.valid) {
      toast(validated.error, "error");
      return;
    }

    start(async () => {
      const res = await updateOrder({
        order_id: group.order_id,
        outlet_id: outletId,
        order_number: orderNumber,
        food_merchant_id: merchantId,
        transaction_date: date,
        deduction_fee: validated.fee,
        is_fake: isFake,
        is_preorder: inventoryEnabled && !isFake ? isPreorder : false,
        company_expense: validated.companyExpense,
        items: items.map((it) => ({
          id: it.id,
          product_variant_id: it.product_variant_id,
          qty: it.qty,
          initial_price: parseNumberInput(it.initial_price),
        })),
      });
      if ((res as any)?.error) toast((res as any).error, "error");
      else {
        onDirtyChange?.(false);
        toast("Transaksi diperbarui", "success");
        if (inventoryEnabled && "stockSync" in res) {
          toastStockSyncFeedback(res.stockSync, res.stockSyncError);
        }
        onDone();
      }
    });
  }

  return (
    <OrderFormBody
      mode="edit"
      idPrefix="edit-order"
      role={role}
      myOutletId={myOutletId}
      outlets={outlets}
      merchants={merchants}
      variantOptions={variantOptions}
      outletId={outletId}
      onOutletChange={setOutletId}
      orderNumber={orderNumber}
      onOrderNumberChange={setOrderNumber}
      merchantId={merchantId}
      onMerchantChange={onMerchantChange}
      date={date}
      onDateChange={setDate}
      items={items}
      onAddItem={addItem}
      onRemoveItem={removeItem}
      onVariantChange={onVariantChange}
      onQtyChange={(i, qty) => setItem(i, { qty })}
      onPriceChange={(i, value) => setItem(i, { initial_price: value })}
      netIncome={netIncome}
      onNetIncomeChange={setNetIncome}
      isFake={isFake}
      onToggleFake={setIsFake}
      isPreorder={isPreorder}
      onTogglePreorder={inventoryEnabled ? setIsPreorder : undefined}
      companyExpense={companyExpense}
      onCompanyExpenseChange={setCompanyExpense}
      totals={totals}
      pending={pending}
      onSubmit={onSubmit}
      onCancel={onCancel}
    />
  );
}

const STAT_TONES = {
  indigo:
    "border-indigo-500 bg-indigo-50 text-indigo-950 ring-indigo-200 dark:border-indigo-400 dark:bg-indigo-950/35 dark:text-indigo-100 dark:ring-indigo-900/50",
  sky: "border-sky-500 bg-sky-50 text-sky-950 ring-sky-200 dark:border-sky-400 dark:bg-sky-950/35 dark:text-sky-100 dark:ring-sky-900/50",
  amber:
    "border-amber-500 bg-amber-50 text-amber-950 ring-amber-200 dark:border-amber-400 dark:bg-amber-950/35 dark:text-amber-100 dark:ring-amber-900/50",
  emerald:
    "border-emerald-500 bg-emerald-50 text-emerald-950 ring-emerald-200 dark:border-emerald-400 dark:bg-emerald-950/35 dark:text-emerald-100 dark:ring-emerald-900/50",
};

const STAT_VALUE_TONES = {
  indigo: "text-indigo-900 dark:text-indigo-100",
  sky: "text-sky-900 dark:text-sky-100",
  amber: "text-amber-900 dark:text-amber-100",
  emerald: "text-emerald-900 dark:text-emerald-100",
};

const STAT_META_TONES = {
  indigo: "text-indigo-700 dark:text-indigo-200",
  sky: "text-sky-700 dark:text-sky-200",
  amber: "text-amber-700 dark:text-amber-200",
  emerald: "text-emerald-700 dark:text-emerald-200",
};

function Stat({
  title,
  value,
  sub,
  tone,
}: {
  title: string;
  value: string;
  sub?: string;
  tone: keyof typeof STAT_TONES;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-l-4 px-3 py-2.5 shadow-sm ring-1 ${STAT_TONES[tone]}`}
    >
      <div
        className={`text-xs uppercase font-bold tracking-wide ${STAT_META_TONES[tone]}`}
      >
        {title}
      </div>
      <div
        className={`mt-1 text-lg sm:text-xl font-extrabold leading-tight break-words tabular-nums ${STAT_VALUE_TONES[tone]}`}
      >
        {value}
      </div>
      {sub && (
        <div
          className={`mt-0.5 text-xs sm:text-sm font-semibold tabular-nums ${STAT_META_TONES[tone]}`}
        >
          {sub}
        </div>
      )}
    </div>
  );
}
