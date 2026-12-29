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
  CopyPlus,
} from "lucide-react";
import { createOrder, updateOrder, deleteOrder } from "./actions";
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
  buildDuplicateOrderSeed,
  buildSaveAndNewResetState,
  formatNumberInput,
  getMerchantVariantPrice,
  isCreateOrderDirty,
  isEditOrderDirty,
  parseNumberInput,
  type EditOrderSnapshot,
  type OrderCreateSeed,
  type OrderFormItem,
} from "./transactionFormUtils";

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

export function TransactionsClient({
  role,
  myOutletId,
  outlets,
  merchants,
  variants,
  initialGroups,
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
  const [duplicateSeed, setDuplicateSeed] = useState<OrderCreateSeed | null>(
    null,
  );
  const [createModalKey, setCreateModalKey] = useState(0);
  const [createFormDirty, setCreateFormDirty] = useState(false);
  const [confirmCloseCreate, setConfirmCloseCreate] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Group | null>(null);
  const [editFormDirty, setEditFormDirty] = useState(false);
  const [confirmCloseEdit, setConfirmCloseEdit] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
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
    setNextOffset(initialNextOffset);
    setHasMore(initialHasMore);
    setIsLoadingMore(false);
  }, [
    initialGroups,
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

  function handleDuplicateOrder(group: Group) {
    const seed = buildDuplicateOrderSeed(
      group,
      role,
      myOutletId,
      variants,
      new Date().toISOString(),
    );
    setDuplicateSeed(seed);
    setCreateFormDirty(false);
    setCreateModalKey((k) => k + 1);
    setOpenCreate(true);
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
    setDuplicateSeed(null);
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
              setDuplicateSeed(null);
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
                      onClick={() => handleDuplicateOrder(g)}
                      title="Duplikat transaksi"
                      aria-label="Duplikat transaksi"
                    >
                      <CopyPlus size={16} />
                    </button>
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
            setDuplicateSeed(null);
            setOpenCreate(false);
          }
        }}
        title={duplicateSeed ? "Duplikat Transaksi" : "Tambah Transaksi"}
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
          initialSeed={duplicateSeed}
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
          setDuplicateSeed(null);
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
      >
        {editingOrder && (
          <EditOrderForm
            role={role}
            myOutletId={myOutletId}
            outlets={outlets}
            merchants={merchants}
            variants={variants}
            group={editingOrder}
            onDirtyChange={setEditFormDirty}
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

function CurrencyInput({
  id,
  value,
  onChange,
  required = false,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <div
      className="flex h-10 w-full overflow-hidden rounded-xl border focus-within:border-brand focus-within:ring-2 focus-within:ring-red-100 dark:focus-within:ring-red-900/30"
      style={{
        backgroundColor: "var(--bg)",
        borderColor: "var(--border)",
        color: "var(--fg)",
      }}
    >
      <span
        className="flex items-center border-r px-3 text-sm font-medium shrink-0"
        style={{ borderColor: "var(--border)", color: "var(--muted)" }}
      >
        Rp
      </span>
      <input
        id={id}
        className="min-w-0 flex-1 bg-transparent px-3 py-2 text-base tabular-nums outline-none sm:text-sm"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(formatNumberInput(e.target.value))}
        required={required}
      />
    </div>
  );
}

function CreateOrderForm({
  role,
  myOutletId,
  outlets,
  merchants,
  variants,
  initialSeed = null,
  onDirtyChange,
  onSavedContinue,
  onDone,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  merchants: Option[];
  variants: Variant[];
  initialSeed?: OrderCreateSeed | null;
  onDirtyChange?: (dirty: boolean) => void;
  onSavedContinue?: () => void;
  onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const [pendingMode, setPendingMode] = useState<"close" | "continue" | null>(
    null,
  );
  const [outletId, setOutletId] = useState<string>(() =>
    role === "kasir"
      ? (myOutletId ?? "")
      : (initialSeed?.outletId ?? ""),
  );
  const [orderNumber, setOrderNumber] = useState(
    () => initialSeed?.orderNumber ?? "",
  );
  const [merchantId, setMerchantId] = useState<string>(
    () => initialSeed?.merchantId ?? "",
  );
  const [date, setDate] = useState<string>(
    () => initialSeed?.date ?? isoToWIBLocalInput(new Date().toISOString()),
  );
  const [netIncome, setNetIncome] = useState<string>(
    () => initialSeed?.netIncome ?? "",
  );
  const [isFake, setIsFake] = useState(() => Boolean(initialSeed?.isFake));
  const [companyExpense, setCompanyExpense] = useState<string>(
    () => initialSeed?.companyExpense ?? "",
  );
  const [items, setItems] = useState<OrderFormItem[]>(() =>
    initialSeed?.items?.length
      ? initialSeed.items
      : [{ key: 1, product_variant_id: "", qty: 1, initial_price: "" }],
  );
  const [retainedMerchantId, setRetainedMerchantId] = useState<string | null>(
    null,
  );
  const [savedSessionCount, setSavedSessionCount] = useState(0);
  const orderNumberInputRef = useRef<HTMLInputElement>(null);
  const [restorableDraft, setRestorableDraft] = useState<{
    data: SavedOrderDraft;
    savedAt: number;
  } | null>(null);
  const [draftChecked, setDraftChecked] = useState(Boolean(initialSeed));

  const isDirty = useMemo(
    () =>
      isCreateOrderDirty(
        {
          orderNumber,
          merchantId,
          netIncome,
          companyExpense,
          items,
        },
        retainedMerchantId,
      ),
    [orderNumber, merchantId, netIncome, companyExpense, items, retainedMerchantId],
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (initialSeed) return;
    const loaded = loadDraft<SavedOrderDraft>(
      ORDER_DRAFT_KEY,
      ORDER_DRAFT_VERSION,
    );
    if (loaded?.data && isOrderDraftMeaningful(loaded.data)) {
      setRestorableDraft(loaded);
    }
    setDraftChecked(true);
  }, [initialSeed]);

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

  const totals = useMemo(() => {
    const gross = items.reduce(
      (a, it) => a + it.qty * parseNumberInput(it.initial_price),
      0,
    );
    const net = parseNumberInput(netIncome);
    const fee = Math.max(gross - net, 0);
    return {
      gross,
      net,
      fee,
      feePercent: feePercent(fee, gross),
      isNetTooHigh: net > gross,
    };
  }, [items, netIncome]);

  function submitOrder(mode: "close" | "continue") {
    if (!outletId) return toast("Outlet wajib dipilih", "error");
    if (!merchantId) return toast("Merchant wajib dipilih", "error");
    for (const it of items) {
      if (!it.product_variant_id)
        return toast("Varian wajib diisi pada semua baris", "error");
      if (it.qty < 1) return toast("Qty harus minimal 1", "error");
      if (parseNumberInput(it.initial_price) < 0)
        return toast("Harga tidak valid", "error");
    }
    const netValue = parseNumberInput(netIncome);
    const grossValue = items.reduce(
      (a, it) => a + it.qty * parseNumberInput(it.initial_price),
      0,
    );
    if (netValue > grossValue)
      return toast(
        "Pendapatan bersih tidak boleh lebih besar dari total omset",
        "error",
      );

    if (isFake && parseNumberInput(companyExpense) < netValue) {
      return toast("Pengeluaran perusahaan tidak boleh lebih kecil dari pendapatan bersih", "error");
    }

    const feeValue = grossValue - netValue;
    setPendingMode(mode);
    start(async () => {
      try {
        const res = await createOrder({
          outlet_id: outletId,
          order_number: orderNumber,
          food_merchant_id: merchantId,
          transaction_date: date,
          deduction_fee: feeValue,
          is_fake: isFake,
          company_expense: parseNumberInput(companyExpense),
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
          setCompanyExpense(next.companyExpense);
          setItems(next.items);
          setRetainedMerchantId(next.merchantId || null);
          setSavedSessionCount((c) => c + 1);
          onDirtyChange?.(false);
          onSavedContinue?.();
          toast("Transaksi tersimpan — siap input berikutnya", "success");
          requestAnimationFrame(() => orderNumberInputRef.current?.focus());
          return;
        }
        onDirtyChange?.(false);
        toast("Transaksi tersimpan", "success");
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

  const submitText =
    pending && pendingMode === "close" ? "Menyimpan..." : "Simpan Transaksi";
  const saveAndNewText =
    pending && pendingMode === "continue"
      ? "Menyimpan..."
      : "Simpan & Input Lagi";
  const netTooHighMessage =
    "Pendapatan bersih tidak boleh lebih besar dari total omset.";

  return (
    <form onSubmit={onSubmit} className="flex h-full min-h-0 min-w-0 flex-col">
      {initialSeed && (
        <div className="mb-2.5 rounded-xl bg-sky-50/90 px-3 py-2 text-xs text-sky-900 dark:bg-sky-950/35 dark:text-sky-200">
          Mode duplikat — nomor pesanan dikosongkan dan waktu diperbarui ke saat ini.
        </div>
      )}
      {savedSessionCount > 0 && (
        <div
          className="mb-2.5 flex items-center gap-2 rounded-xl bg-emerald-50/90 px-3 py-2 text-xs font-medium text-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-200"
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
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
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
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 lg:flex-row lg:gap-3">
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 lg:gap-3">
          <div
            className="grid shrink-0 grid-cols-2 gap-1.5 rounded-xl border p-1.5 min-w-0 sm:gap-3 sm:p-4 md:grid-cols-3"
            style={{
              borderColor: "var(--border)",
              backgroundColor:
                "color-mix(in oklab, var(--bg) 55%, var(--card))",
            }}
          >
            <div className="col-span-2 min-w-0 md:col-span-3">
              <label htmlFor="create-order-outlet" className="label">Outlet</label>
              {role === "kasir" ? (
                <input
                  id="create-order-outlet"
                  className="input"
                  disabled
                  value={
                    outlets.find((o) => o.id === myOutletId)?.name ??
                    "(belum diassign)"
                  }
                />
              ) : (
                <select
                  id="create-order-outlet"
                  className="input"
                  value={outletId}
                  onChange={(e) => setOutletId(e.target.value)}
                  required
                >
                  <option value="">-- pilih outlet --</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="min-w-0">
              <label htmlFor="create-order-number" className="label">Nomor Pesanan</label>
              <input
                ref={orderNumberInputRef}
                id="create-order-number"
                className="input"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="Opsional"
                maxLength={80}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="create-order-merchant" className="label">Food Merchant</label>
              <select
                id="create-order-merchant"
                className="input"
                value={merchantId}
                onChange={(e) => onMerchantChange(e.target.value)}
                required
              >
                <option value="">-- pilih --</option>
                {merchants.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <label htmlFor="create-order-date" className="label">Tanggal/Waktu</label>
              <input
                id="create-order-date"
                className="input"
                type="datetime-local"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          <div
            className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border p-2.5 min-w-0 sm:p-4"
            style={{
              borderColor: "var(--border)",
              backgroundColor:
                "color-mix(in oklab, var(--bg) 55%, var(--card))",
            }}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="label">Item Transaksi</span>
              <button
                type="button"
                className="btn-outline h-9 shrink-0 px-2.5 text-sm sm:h-10 sm:px-3"
                onClick={addItem}
              >
                <Plus size={14} />
                <span className="hidden sm:inline">Tambah</span> Varian
              </button>
            </div>
            <div className="-mr-1 min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-1 sm:max-h-[22rem] lg:max-h-[calc(92vh-18rem)]">
              {items.map((it, i) => (
                <div
                  key={it.key}
                  className="relative grid grid-cols-2 gap-2 items-end rounded-xl border p-2.5 min-w-0 sm:grid-cols-12"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--card)",
                  }}
                >
                  <div className="col-span-2 min-w-0 pr-11 sm:col-span-12 md:col-span-5 md:pr-0">
                    <label
                      htmlFor={`variant-${it.key}`}
                      className="text-xs"
                      style={{ color: "var(--muted)" }}
                    >
                      Varian
                    </label>
                    <Combobox
                      id={`variant-${it.key}`}
                      options={variantOptions}
                      value={it.product_variant_id}
                      onChange={(v) => onVariantChange(i, v)}
                      placeholder="-- pilih --"
                    />
                  </div>
                  <div className="col-span-1 min-w-0 sm:col-span-4 md:col-span-2">
                    <label
                      className="text-xs"
                      style={{ color: "var(--muted)" }}
                      htmlFor={`qty-${it.key}`}
                    >
                      Qty
                    </label>
                    <input
                      id={`qty-${it.key}`}
                      className="input"
                      type="number"
                      min={1}
                      step={1}
                      value={it.qty}
                      onChange={(e) =>
                        setItem(i, { qty: Number(e.target.value) })
                      }
                      required
                    />
                  </div>
      <div className="col-span-1 min-w-0 sm:col-span-8 md:col-span-4">
                    <label
                      className="text-xs"
                      style={{ color: "var(--muted)" }}
                      htmlFor={`price-${it.key}`}
                    >
                      Harga
                    </label>
                    <CurrencyInput
                      id={`price-${it.key}`}
                      value={it.initial_price}
                      onChange={(value) => setItem(i, { initial_price: value })}
                      required
                    />
                  </div>
                  <div className="absolute right-2 top-2 md:static md:col-span-1 md:flex md:justify-end md:pb-0.5">
                    <button
                      type="button"
                      className="btn-ghost text-red-600 dark:text-red-400 h-10 w-10 p-0"
                      onClick={() => removeItem(i)}
                      disabled={items.length === 1}
                      title="Hapus baris"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:hidden mt-2 border-t pt-4" style={{ borderColor: "var(--border)" }}>
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">
              <input type="checkbox" checked={isFake} onChange={(e) => setIsFake(e.target.checked)} className="rounded accent-brand focus:ring-red-500" />
              Tandai sebagai Fake Order
            </label>
            {isFake && (
              <div className="min-w-0 rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-900/60 dark:bg-red-950/30 space-y-3">
                <div>
                  <label
                    htmlFor="mobile-company-expense"
                    className="mb-2 block text-sm font-bold text-red-800 dark:text-red-200"
                  >
                    Pengeluaran Dana Perusahaan
                  </label>
                  <CurrencyInput
                    id="mobile-company-expense"
                    value={companyExpense}
                    onChange={setCompanyExpense}
                    required
                  />
                </div>
                <div className="pt-2 border-t border-red-200 dark:border-red-900/40">
                  <div className="text-sm font-bold text-red-800 dark:text-red-200 mb-1">Total Biaya Hangus</div>
                  <div className="text-lg font-black tabular-nums text-red-700 dark:text-red-400">
                    {formatIDR(Math.max(0, parseNumberInput(companyExpense) - parseNumberInput(netIncome)))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <aside className="hidden min-w-0 shrink-0 space-y-3 lg:sticky lg:top-0 lg:block lg:w-80">
          <div
            className="grid grid-cols-1 gap-3 rounded-xl border p-4 min-w-0"
            style={{
              borderColor: "var(--border)",
              backgroundColor:
                "color-mix(in oklab, var(--bg) 55%, var(--card))",
            }}
          >
              <div className="min-w-0 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <label
                className="mb-2 block text-sm font-bold text-emerald-800 dark:text-emerald-200"
                htmlFor="net-income"
              >
                Pendapatan Bersih (1 transaksi)
              </label>
              <CurrencyInput
                id="net-income"
                value={netIncome}
                onChange={setNetIncome}
                required
              />
              {!isFake && (
                <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
                  Potongan/komisi dihitung otomatis dari total omset dikurangi
                  pendapatan bersih.
                </p>
              )}
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={isFake} onChange={(e) => setIsFake(e.target.checked)} className="rounded accent-brand focus:ring-red-500" />
              Tandai sebagai Fake Order
            </label>
            {isFake && (
              <div className="min-w-0 rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-900/60 dark:bg-red-950/30 space-y-3">
                <div>
                  <label
                    htmlFor="desktop-company-expense"
                    className="mb-2 block text-sm font-bold text-red-800 dark:text-red-200"
                  >
                    Pengeluaran Dana Perusahaan
                  </label>
                  <CurrencyInput
                    id="desktop-company-expense"
                    value={companyExpense}
                    onChange={setCompanyExpense}
                    required
                  />
                </div>
                <div className="pt-2 border-t border-red-200 dark:border-red-900/40">
                  <div className="text-sm font-bold text-red-800 dark:text-red-200 mb-1">Total Biaya Hangus</div>
                  <div className="text-lg font-black tabular-nums text-red-700 dark:text-red-400">
                    {formatIDR(Math.max(0, parseNumberInput(companyExpense) - parseNumberInput(netIncome)))}
                  </div>
                </div>
              </div>
            )}
            {!isFake && (
              <div className="grid grid-cols-1 gap-2 min-w-0">
                <SummaryMetric
                  label="Total Omset"
                  value={formatIDR(totals.gross)}
                />
                <SummaryMetric
                  label="Potongan/Komisi"
                  value={formatIDR(totals.fee)}
                  sub={`${formatPercent(totals.feePercent)} dari total omset`}
                  danger={totals.isNetTooHigh}
                />
                <SummaryMetric
                  label="Pendapatan Bersih"
                  value={formatIDR(totals.net)}
                  valueClassName="text-emerald-700 dark:text-emerald-400"
                />
                {totals.isNetTooHigh && (
                  <div className="text-xs text-red-700 dark:text-red-300">
                    {netTooHighMessage}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <button
              type="submit"
              className="btn-primary h-11 w-full"
              disabled={pending}
            >
              {submitText}
            </button>
            <button
              type="button"
              className="btn-outline h-10 w-full text-sm"
              disabled={pending}
              onClick={() => submitOrder("continue")}
            >
              {saveAndNewText}
            </button>
          </div>
        </aside>
      </div>

      <div
        className="-mx-4 mt-2 shrink-0 border-t px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden"
        style={{
          backgroundColor: "var(--card)",
          borderColor: "var(--border)",
        }}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <div className="min-w-0">
            <label htmlFor="mobile-net-income" className="mb-1 block text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              Pendapatan Bersih
            </label>
            <CurrencyInput id="mobile-net-income" value={netIncome} onChange={setNetIncome} required />
          </div>
          {!isFake && (
            <div
              className="min-w-[6.5rem] rounded-xl border px-2.5 py-2 text-right tabular-nums"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--bg)",
              }}
            >
              <div
                className="text-[11px] font-medium"
                style={{ color: "var(--muted)" }}
              >
                Total Omset
              </div>
              <div className="text-sm font-bold leading-tight">
                {formatIDR(totals.gross)}
              </div>
            </div>
          )}
        </div>
        {!isFake && (
          <div
            className="mt-2 grid grid-cols-2 gap-2 rounded-xl border px-2.5 py-2 text-xs tabular-nums"
            style={{ borderColor: "var(--border)", backgroundColor: "var(--bg)" }}
          >
            <div className="min-w-0">
              <div className="font-medium" style={{ color: "var(--muted)" }}>
                Potongan
              </div>
              <div
                className={`truncate font-bold ${
                  totals.isNetTooHigh ? "text-red-700 dark:text-red-300" : ""
                }`}
              >
                {formatIDR(totals.fee)}
              </div>
            </div>
            <div className="min-w-0 text-right">
              <div className="font-medium" style={{ color: "var(--muted)" }}>
                Bersih
              </div>
              <div className="truncate font-bold text-emerald-700 dark:text-emerald-400">
                {formatIDR(totals.net)}
              </div>
            </div>
          </div>
        )}
        {totals.isNetTooHigh && (
          <div className="mt-1.5 text-xs text-red-700 dark:text-red-300">
            {netTooHighMessage}
          </div>
        )}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            className="btn-outline h-11 w-full px-2 text-xs sm:text-sm"
            disabled={pending}
            onClick={() => submitOrder("continue")}
          >
            {pending && pendingMode === "continue"
              ? "Menyimpan..."
              : "Simpan & Lagi"}
          </button>
          <button
            type="submit"
            className="btn-primary h-11 w-full px-2 text-xs sm:text-sm"
            disabled={pending}
          >
            {pending && pendingMode === "close" ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </div>
    </form>
  );
}

function SummaryMetric({
  label,
  value,
  sub,
  danger = false,
  wide = false,
  valueClassName = "",
}: {
  label: string;
  value: string;
  sub?: string;
  danger?: boolean;
  wide?: boolean;
  valueClassName?: string;
}) {
  return (
    <div
      className={`min-w-0 rounded-xl border p-2.5 ${wide ? "col-span-2 lg:col-span-1" : ""}`}
      style={{ borderColor: "var(--border)", backgroundColor: "var(--card)" }}
    >
      <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>
        {label}
      </div>
      <div
        className={`mt-0.5 break-words text-base font-bold tabular-nums ${danger ? "text-red-700 dark:text-red-300" : valueClassName}`}
      >
        {value}
      </div>
      {sub && (
        <div className="mt-0.5 text-[11px] tabular-nums" style={{ color: "var(--muted)" }}>
          {sub}
        </div>
      )}
    </div>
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
  group,
  onDirtyChange,
  onDone,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  merchants: Option[];
  variants: Variant[];
  group: Group;
  onDirtyChange?: (dirty: boolean) => void;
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

  const totals = useMemo(() => {
    const gross = items.reduce(
      (a, it) => a + it.qty * parseNumberInput(it.initial_price),
      0,
    );
    const net = parseNumberInput(netIncome);
    const fee = Math.max(gross - net, 0);
    return {
      gross,
      net,
      fee,
      feePercent: feePercent(fee, gross),
      isNetTooHigh: net > gross,
    };
  }, [items, netIncome]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!outletId) return toast("Outlet wajib dipilih", "error");
    if (!merchantId) return toast("Merchant wajib dipilih", "error");
    for (const it of items) {
      if (!it.product_variant_id)
        return toast("Varian wajib diisi pada semua baris", "error");
      if (it.qty < 1) return toast("Qty harus minimal 1", "error");
      if (parseNumberInput(it.initial_price) < 0)
        return toast("Harga tidak valid", "error");
    }
    if (totals.isNetTooHigh)
      return toast(
        "Pendapatan bersih tidak boleh lebih besar dari total omset",
        "error",
      );

    start(async () => {
      const res = await updateOrder({
        order_id: group.order_id,
        outlet_id: outletId,
        order_number: orderNumber,
        food_merchant_id: merchantId,
        transaction_date: date,
        deduction_fee: totals.fee,
        is_fake: isFake,
        company_expense: parseNumberInput(companyExpense),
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
        onDone();
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div
        className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl border p-3 min-w-0"
        style={{
          borderColor: "var(--border)",
          backgroundColor: "color-mix(in oklab, var(--bg) 55%, var(--card))",
        }}
      >
        <div className="md:col-span-3 min-w-0">
          <label htmlFor="edit-order-outlet" className="label">Outlet</label>
          {role === "kasir" ? (
            <input
              id="edit-order-outlet"
              className="input"
              disabled
              value={
                outlets.find((o) => o.id === myOutletId)?.name ??
                "(belum diassign)"
              }
            />
          ) : (
            <select
              id="edit-order-outlet"
              className="input"
              value={outletId}
              onChange={(e) => setOutletId(e.target.value)}
              required
            >
              <option value="">-- pilih outlet --</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div>
          <label htmlFor="edit-order-number" className="label">Nomor Pesanan</label>
          <input
            id="edit-order-number"
            className="input"
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder="Opsional"
            maxLength={80}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="edit-order-merchant" className="label">Food Merchant</label>
          <select
            id="edit-order-merchant"
            className="input"
            value={merchantId}
            onChange={(e) => onMerchantChange(e.target.value)}
            required
          >
            <option value="">-- pilih --</option>
            {merchants.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor="edit-order-date" className="label">Tanggal/Waktu</label>
          <input
            id="edit-order-date"
            className="input"
            type="datetime-local"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </div>

      <div
        className="rounded-xl border p-3 min-w-0"
        style={{
          borderColor: "var(--border)",
          backgroundColor: "color-mix(in oklab, var(--bg) 55%, var(--card))",
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2">
          <span className="label">Item Transaksi</span>
          <button
            type="button"
            className="btn-outline w-full sm:w-auto"
            onClick={addItem}
          >
            <Plus size={14} /> Tambah Varian
          </button>
        </div>
        <div className="-mr-1 max-h-[34vh] space-y-2 overflow-y-auto overscroll-contain pr-1 sm:max-h-[22rem] lg:max-h-[calc(92vh-18rem)]">
          {items.map((it, i) => (
            <div
              key={it.key}
              className="relative grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-xl border p-2.5 min-w-0"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--card)",
              }}
            >
              <div className="min-w-0 pr-11 sm:col-span-12 md:col-span-5 md:pr-0">
                <label htmlFor={`edit-variant-${it.key}`} className="text-xs" style={{ color: "var(--muted)" }}>
                  Varian
                </label>
                <Combobox
                  id={`edit-variant-${it.key}`}
                  options={variantOptions}
                  value={it.product_variant_id}
                  onChange={(v) => onVariantChange(i, v)}
                  placeholder="-- pilih --"
                />
              </div>
              <div className="min-w-0 sm:col-span-4 md:col-span-2">
                <label htmlFor={`edit-qty-${it.key}`} className="text-xs" style={{ color: "var(--muted)" }}>
                  Qty
                </label>
                <input
                  id={`edit-qty-${it.key}`}
                  className="input"
                  type="number"
                  min={1}
                  step={1}
                  value={it.qty}
                  onChange={(e) => setItem(i, { qty: Number(e.target.value) })}
                  required
                />
              </div>
              <div className="min-w-0 sm:col-span-8 md:col-span-4">
                <label htmlFor={`edit-price-${it.key}`} className="text-xs" style={{ color: "var(--muted)" }}>
                  Harga
                </label>
                <CurrencyInput
                  id={`edit-price-${it.key}`}
                  value={it.initial_price}
                  onChange={(value) => setItem(i, { initial_price: value })}
                  required
                />
              </div>
              <div className="absolute right-2 top-2 md:static md:col-span-1 md:flex md:justify-end md:pb-0.5">
                <button
                  type="button"
                  className="btn-ghost text-red-600 dark:text-red-400 h-10 w-10 p-0"
                  onClick={() => removeItem(i)}
                  disabled={items.length === 1}
                  title="Hapus baris"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div
        className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border p-3 min-w-0"
        style={{
          borderColor: "var(--border)",
          backgroundColor: "color-mix(in oklab, var(--bg) 55%, var(--card))",
        }}
      >
        <div className="min-w-0 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <label htmlFor="edit-net-income" className="mb-2 block text-sm font-bold text-emerald-800 dark:text-emerald-200">
            Pendapatan Bersih (1 transaksi)
          </label>
          <CurrencyInput id="edit-net-income" value={netIncome} onChange={setNetIncome} required />
          {!isFake && (
            <p className="text-xs mt-1 text-emerald-700 dark:text-emerald-300">
              Potongan/komisi dihitung otomatis dari total omset dikurangi
              pendapatan bersih.
            </p>
          )}
        </div>
        <div className="min-w-0 text-left sm:text-right space-y-1">
          <label className="flex sm:justify-end items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">
            <input type="checkbox" checked={isFake} onChange={(e) => setIsFake(e.target.checked)} className="rounded accent-brand focus:ring-red-500" />
            Tandai sebagai Fake Order
          </label>
          
          {isFake && (
            <div className="min-w-0 rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-900/60 dark:bg-red-950/30 mb-2 text-left space-y-3">
              <div>
                <label htmlFor="edit-company-expense" className="mb-2 block text-sm font-bold text-red-800 dark:text-red-200">
                  Pengeluaran Dana Perusahaan
                </label>
                <CurrencyInput id="edit-company-expense" value={companyExpense} onChange={setCompanyExpense} required />
              </div>
              <div className="pt-2 border-t border-red-200 dark:border-red-900/40">
                <div className="text-sm font-bold text-red-800 dark:text-red-200 mb-1">Total Biaya Hangus</div>
                <div className="text-lg font-black tabular-nums text-red-700 dark:text-red-400">
                  {formatIDR(Math.max(0, parseNumberInput(companyExpense) - parseNumberInput(netIncome)))}
                </div>
              </div>
            </div>
          )}

          {!isFake && (
            <>
              <div className="text-sm" style={{ color: "var(--muted)" }}>
                Total Omset
              </div>
              <div className="text-base sm:text-lg font-semibold">
                {formatIDR(totals.gross)}
              </div>
              
              <div className="text-sm" style={{ color: "var(--muted)" }}>
                Potongan/Komisi
              </div>
              <div
                className={`text-base sm:text-lg font-semibold ${totals.isNetTooHigh ? "text-red-700 dark:text-red-300" : ""}`}
              >
                {formatIDR(totals.fee)}
              </div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                {formatPercent(totals.feePercent)} dari total omset
              </div>
              
              <div className="text-sm" style={{ color: "var(--muted)" }}>
                Pendapatan Bersih
              </div>
              <div className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                {formatIDR(totals.net)}
              </div>
            </>
          )}
          {totals.isNetTooHigh && (
            <div className="text-xs text-red-700 dark:text-red-300">
              Pendapatan bersih tidak boleh lebih besar dari total omset.
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-end pt-1">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Menyimpan..." : "Simpan Perubahan"}
        </button>
      </div>
    </form>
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
