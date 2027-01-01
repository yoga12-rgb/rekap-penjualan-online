"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  Layers,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay, isoToWIBLocalInput } from "@/lib/date";
import type {
  CachedInvCategoryRow,
  CachedInvProductRow,
  CachedLocationRow,
} from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import {
  formatHoursLeftLabel,
  hoursUntilIso,
  type InvActiveBatchRow,
} from "../inventoryData";
import {
  createInventorySaleAction,
  loadSalesHistoryAction,
  voidInventorySaleAction,
} from "./actions";
import {
  buildSalePayloadFromCart,
  canVoidSale,
  getCartItemTotalQty,
  getRecommendedClearanceDiscount,
  partitionProductBatches,
  SALE_TYPE_LABELS,
  validateCartAgainstStock,
  type InvSaleType,
  type SaleCartItem,
  type SaleHistoryRow,
} from "./salesUtils";

type PageTab = "input" | "history";
type CatalogFilter = "all" | "perishable" | "non_perishable" | "expiring";

function currentWibLocalValue(): string {
  return isoToWIBLocalInput(new Date().toISOString());
}

export function InventorySalesClient({
  currentUserId,
  isAdmin,
  myOutletId,
  todayWibKey,
  initialNowMs,
  outlets,
  categories,
  products,
  batches,
  initialHistory,
  loadError,
}: {
  currentUserId: string;
  isAdmin: boolean;
  myOutletId: string | null;
  todayWibKey: string;
  initialNowMs: number;
  outlets: CachedLocationRow[];
  categories: CachedInvCategoryRow[];
  products: CachedInvProductRow[];
  batches: InvActiveBatchRow[];
  initialHistory: SaleHistoryRow[];
  loadError: string | null;
}) {
  const router = useRouter();
  const defaultOutletId =
    outlets.find((o) => o.id === myOutletId)?.id ?? outlets[0]?.id ?? "";

  const [pageTab, setPageTab] = useState<PageTab>("input");
  const [selectedOutletId, setSelectedOutletId] = useState(defaultOutletId);
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [showZeroStock, setShowZeroStock] = useState(false);

  const [cart, setCart] = useState<SaleCartItem[]>([]);
  const [occurredAtLocal, setOccurredAtLocal] = useState<string>(() =>
    currentWibLocalValue(),
  );
  const [notes, setNotes] = useState("");
  const [saleType, setSaleType] = useState<InvSaleType>("regular");
  const [clearanceDiscount, setClearanceDiscount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  // Batch picker modal state
  const [pickerProductId, setPickerProductId] = useState<string | null>(null);
  const [pickerMode, setPickerMode] = useState<"fefo" | "manual">("fefo");
  const [pickerDrafts, setPickerDrafts] = useState<Record<string, string>>({});

  // History state
  const [historyRows, setHistoryRows] = useState<SaleHistoryRow[]>(initialHistory);
  const [historyDate, setHistoryDate] = useState(todayWibKey);
  const [historyOutletFilter, setHistoryOutletFilter] = useState(
    isAdmin ? "" : defaultOutletId,
  );
  const [historyLoading, setHistoryLoading] = useState(false);

  // Void modal state
  const [voidTarget, setVoidTarget] = useState<SaleHistoryRow | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidBusy, setVoidBusy] = useState(false);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  const outletBatchesByProduct = useMemo(() => {
    const grouped = new Map<string, InvActiveBatchRow[]>();
    for (const batch of batches) {
      if (batch.location_id !== selectedOutletId) continue;
      const list = grouped.get(batch.product_id) ?? [];
      list.push(batch);
      grouped.set(batch.product_id, list);
    }
    return grouped;
  }, [batches, selectedOutletId]);

  const metaByProduct = useMemo(() => {
    const map = new Map<string, ReturnType<typeof partitionProductBatches>>();
    for (const product of products) {
      const list = outletBatchesByProduct.get(product.id) ?? [];
      map.set(product.id, partitionProductBatches(list, initialNowMs));
    }
    return map;
  }, [products, outletBatchesByProduct, initialNowMs]);

  const sellableByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const [pid, meta] of metaByProduct.entries()) {
      map.set(pid, meta.sellableQty);
    }
    return map;
  }, [metaByProduct]);

  const batchRemainingById = useMemo(() => {
    const map = new Map<string, number>();
    for (const batch of batches) {
      if (batch.location_id === selectedOutletId) {
        map.set(batch.id, batch.remaining_qty);
      }
    }
    return map;
  }, [batches, selectedOutletId]);

  const cartByProduct = useMemo(
    () => new Map(cart.map((item) => [item.product_id, item])),
    [cart],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const meta = metaByProduct.get(p.id);
      const sellable = meta?.sellableQty ?? 0;
      if (!showZeroStock && sellable <= 0) return false;
      if (categoryFilter && p.category_id !== categoryFilter) return false;
      if (catalogFilter === "perishable" && !p.is_perishable) return false;
      if (catalogFilter === "non_perishable" && p.is_perishable) return false;
      if (catalogFilter === "expiring") {
        const nearest = meta?.nearestExpiringBatch;
        if (!nearest?.expires_at) return false;
        const hrs = hoursUntilIso(nearest.expires_at, initialNowMs);
        if (hrs > p.expiry_warning_hours) return false;
      }
      if (!q) return true;
      return (
        p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
      );
    });
  }, [
    products,
    metaByProduct,
    showZeroStock,
    categoryFilter,
    catalogFilter,
    search,
    initialNowMs,
  ]);

  const cartTotalUnits = useMemo(
    () => cart.reduce((sum, item) => sum + getCartItemTotalQty(item), 0),
    [cart],
  );

  function handleOutletChange(nextOutletId: string) {
    if (nextOutletId === selectedOutletId) return;
    setSelectedOutletId(nextOutletId);
    setCart([]);
  }

  function adjustFefoQty(productId: string, delta: number) {
    const maxSellable = sellableByProduct.get(productId) ?? 0;
    setCart((prev) => {
      const existing = prev.find((c) => c.product_id === productId);
      const currentQty = existing ? getCartItemTotalQty(existing) : 0;
      const nextQty = Math.max(0, Math.min(maxSellable, currentQty + delta));
      if (nextQty === 0) return prev.filter((c) => c.product_id !== productId);
      if (!existing) {
        return [...prev, { product_id: productId, splits: [{ batch_id: null, quantity: nextQty }] }];
      }
      return prev.map((c) =>
        c.product_id === productId
          ? { ...c, splits: [{ batch_id: null, quantity: nextQty }] }
          : c,
      );
    });
  }

  function openBatchPicker(productId: string) {
    const meta = metaByProduct.get(productId);
    const existing = cartByProduct.get(productId);
    const hasManual =
      existing?.splits.some((s) => s.batch_id !== null) ?? false;
    const drafts: Record<string, string> = {};
    for (const batch of meta?.sellableBatches ?? []) {
      const split = existing?.splits.find((s) => s.batch_id === batch.id);
      drafts[batch.id] = split ? String(split.quantity) : "";
    }
    setPickerProductId(productId);
    setPickerMode(hasManual ? "manual" : "fefo");
    setPickerDrafts(drafts);
  }

  function applyBatchPicker() {
    if (!pickerProductId) return;
    const meta = metaByProduct.get(pickerProductId);
    if (!meta) return;

    if (pickerMode === "fefo") {
      const existing = cartByProduct.get(pickerProductId);
      const qty = existing ? getCartItemTotalQty(existing) : 1;
      const clamped = Math.max(1, Math.min(meta.sellableQty, qty));
      setCart((prev) => {
        if (prev.some((c) => c.product_id === pickerProductId)) {
          return prev.map((c) =>
            c.product_id === pickerProductId
              ? { ...c, splits: [{ batch_id: null, quantity: clamped }] }
              : c,
          );
        }
        return [
          ...prev,
          { product_id: pickerProductId, splits: [{ batch_id: null, quantity: clamped }] },
        ];
      });
      setPickerProductId(null);
      return;
    }

    const splits: Array<{ batch_id: string | null; quantity: number }> = [];
    for (const batch of meta.sellableBatches) {
      const raw = (pickerDrafts[batch.id] ?? "").trim();
      if (!raw || raw === "0") continue;
      const num = Number(raw);
      if (!Number.isInteger(num) || num < 0 || num > batch.remaining_qty) {
        toast(`Qty batch tidak valid (maks ${batch.remaining_qty}).`, "error");
        return;
      }
      if (num > 0) splits.push({ batch_id: batch.id, quantity: num });
    }

    setCart((prev) => {
      if (splits.length === 0) {
        return prev.filter((c) => c.product_id !== pickerProductId);
      }
      if (prev.some((c) => c.product_id === pickerProductId)) {
        return prev.map((c) =>
          c.product_id === pickerProductId ? { ...c, splits } : c,
        );
      }
      return [...prev, { product_id: pickerProductId, splits }];
    });
    setPickerProductId(null);
  }

  async function refreshHistory(dateKey: string, outletFilter: string) {
    setHistoryLoading(true);
    const res = await loadSalesHistoryAction(dateKey, outletFilter || null);
    setHistoryLoading(false);
    if (res.error) {
      toast(res.error, "error");
      return;
    }
    setHistoryRows(res.rows);
  }

  async function handleSubmitSale() {
    if (submitting) return;
    if (!selectedOutletId) {
      toast("Pilih outlet terlebih dahulu.", "error");
      return;
    }
    const validationErr = validateCartAgainstStock(
      cart,
      sellableByProduct,
      batchRemainingById,
    );
    if (validationErr) {
      toast(validationErr, "error");
      return;
    }

    const occurredValue = isAdmin ? occurredAtLocal : currentWibLocalValue();
    const parsedDisc =
      saleType === "clearance"
        ? Math.max(0, Math.min(100, Number(clearanceDiscount) || 0))
        : 0;
    setSubmitting(true);
    const res = await createInventorySaleAction({
      location_id: selectedOutletId,
      occurred_at: occurredValue,
      notes: notes.trim() || null,
      sale_type: saleType,
      discount_percent: parsedDisc,
      items: buildSalePayloadFromCart(cart),
    });
    setSubmitting(false);

    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Penjualan stok berhasil dicatat (FEFO).", "success");
    setCart([]);
    setNotes("");
    setSaleType("regular");
    setClearanceDiscount("");
    setMobileCartOpen(false);
    router.refresh();
    void refreshHistory(historyDate, historyOutletFilter);
  }

  async function handleConfirmVoid() {
    if (!voidTarget || voidBusy) return;
    setVoidBusy(true);
    const res = await voidInventorySaleAction(voidTarget.id, voidReason || null);
    setVoidBusy(false);

    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Transaksi penjualan stok dibatalkan & stok dipulihkan.", "success");
    setVoidTarget(null);
    setVoidReason("");
    router.refresh();
    void refreshHistory(historyDate, historyOutletFilter);
  }

  const pickerProduct = pickerProductId ? productById.get(pickerProductId) : null;
  const pickerMeta = pickerProductId ? metaByProduct.get(pickerProductId) : null;

  if (outlets.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Penjualan Stok (FEFO)
        </h1>
        <EmptyState
          icon={ShoppingCart}
          title="Belum ada outlet retail"
          description="Pastikan akun Anda terhubung ke outlet retail aktif untuk mencatat penjualan stok."
        />
      </div>
    );
  }

  const cartPanelContent = (
    <div className="space-y-3">
      {cart.length === 0 ? (
        <div
          className="rounded-xl bg-slate-50/90 p-4 text-center text-xs dark:bg-slate-800/45"
          style={{ color: "var(--muted)" }}
        >
          Pilih produk dari katalog untuk mulai mencatat penjualan stok.
        </div>
      ) : (
        <ul className="space-y-2 max-h-[42dvh] overflow-y-auto pr-0.5">
          {cart.map((item) => {
            const product = productById.get(item.product_id);
            const totalQty = getCartItemTotalQty(item);
            const isManual = item.splits.some((s) => s.batch_id !== null);
            return (
              <li
                key={item.product_id}
                className="rounded-xl bg-slate-50/90 p-2.5 text-xs dark:bg-slate-800/45 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">
                      {product?.name ?? "Produk"}
                    </div>
                    <div style={{ color: "var(--muted)" }}>
                      {isManual
                        ? `Manual (${item.splits.length} batch)`
                        : "FEFO Otomatis"}{" "}
                      · {totalQty} {product?.unit}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Hapus ${product?.name ?? "item"} dari keranjang`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-[var(--hover)] hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400"
                    onClick={() =>
                      setCart((prev) =>
                        prev.filter((c) => c.product_id !== item.product_id),
                      )
                    }
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-[var(--hover)] dark:text-slate-300"
                    onClick={() => openBatchPicker(item.product_id)}
                  >
                    <Layers size={12} aria-hidden="true" />
                    Pilih Batch
                  </button>
                  {!isManual && (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Kurangi ${product?.name ?? "item"}`}
                        className="btn-outline h-8 w-8 p-0"
                        onClick={() => adjustFefoQty(item.product_id, -1)}
                      >
                        <Minus size={13} aria-hidden="true" />
                      </button>
                      <span className="min-w-[2rem] text-center font-bold tabular-nums">
                        {totalQty}
                      </span>
                      <button
                        type="button"
                        aria-label={`Tambah ${product?.name ?? "item"}`}
                        className="btn-outline h-8 w-8 p-0"
                        disabled={totalQty >= (sellableByProduct.get(item.product_id) ?? 0)}
                        onClick={() => adjustFefoQty(item.product_id, 1)}
                      >
                        <Plus size={13} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="space-y-1.5">
        <span className="label">Tipe Penjualan</span>
        <div
          role="tablist"
          aria-label="Tipe penjualan stok"
          className="grid grid-cols-3 gap-1 rounded-xl p-1"
          style={{ backgroundColor: "var(--hover)" }}
        >
          {(["regular", "preorder_corporate", "clearance"] as const).map(
            (type) => (
              <button
                key={type}
                type="button"
                role="tab"
                aria-selected={saleType === type}
                onClick={() => {
                  setSaleType(type);
                  if (type === "clearance" && !clearanceDiscount.trim()) {
                    const suggested = getRecommendedClearanceDiscount(
                      cart,
                      productById,
                    );
                    if (suggested > 0) {
                      setClearanceDiscount(String(Math.round(suggested)));
                    }
                  }
                }}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                  saleType === type
                    ? "bg-brand text-white"
                    : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
                )}
              >
                {type === "preorder_corporate"
                  ? "Pre-Order"
                  : SALE_TYPE_LABELS[type]}
              </button>
            ),
          )}
        </div>
        {saleType === "preorder_corporate" && (
          <p className="text-[11px]" style={{ color: "var(--muted)" }}>
            Dikecualikan dari rata-rata forecast ritel harian.
          </p>
        )}
        {saleType === "clearance" && (
          <div className="pt-1">
            <label htmlFor="sale-clearance-discount" className="label">
              Diskon Clearance (%)
            </label>
            <input
              id="sale-clearance-discount"
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="any"
              className="input mt-1 h-9 text-xs tabular-nums"
              placeholder="Mis. 20"
              value={clearanceDiscount}
              onChange={(e) => setClearanceDiscount(e.target.value)}
            />
          </div>
        )}
      </div>

      {isAdmin && (
        <div>
          <label htmlFor="sale-occurred-at" className="label">
            Waktu Transaksi (WIB)
          </label>
          <input
            id="sale-occurred-at"
            type="datetime-local"
            className="input mt-1 h-9 text-xs"
            value={occurredAtLocal}
            onChange={(e) => setOccurredAtLocal(e.target.value)}
          />
        </div>
      )}

      <div>
        <label htmlFor="sale-notes" className="label">
          Catatan (opsional)
        </label>
        <textarea
          id="sale-notes"
          rows={2}
          maxLength={500}
          className="input mt-1 text-xs"
          placeholder="Keterangan tambahan..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <button
        type="button"
        className="btn-primary w-full"
        disabled={submitting || cart.length === 0}
        onClick={handleSubmitSale}
      >
        {submitting
          ? "Menyimpan..."
          : `Simpan Penjualan (${cartTotalUnits.toLocaleString("id-ID")} unit)`}
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Penjualan Stok (FEFO)
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Catat pengurangan stok penjualan berbasis FEFO dengan dukungan
            pemilihan batch manual dan pembatalan (void).
          </p>
        </div>
        <RefreshButton />
      </div>

      <div
        role="tablist"
        aria-label="Mode halaman penjualan stok"
        className="inline-flex gap-1 rounded-xl p-1"
        style={{ backgroundColor: "var(--hover)" }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={pageTab === "input"}
          onClick={() => setPageTab("input")}
          className={cn(
            "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
            pageTab === "input"
              ? "bg-brand text-white"
              : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
          )}
        >
          Input Penjualan
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={pageTab === "history"}
          onClick={() => {
            setPageTab("history");
            void refreshHistory(historyDate, historyOutletFilter);
          }}
          className={cn(
            "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
            pageTab === "history"
              ? "bg-brand text-white"
              : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
          )}
        >
          Riwayat ({historyRows.length})
        </button>
      </div>

      {loadError && <ErrorState title="Terjadi kendala data" message={loadError} />}

      {pageTab === "input" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px] lg:items-start">
          <div className="space-y-3 min-w-0">
            <div className="card p-3 space-y-2.5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {isAdmin ? (
                  <div>
                    <label htmlFor="sales-outlet" className="label">
                      Outlet
                    </label>
                    <select
                      id="sales-outlet"
                      className="input mt-1 h-9"
                      value={selectedOutletId}
                      onChange={(e) => handleOutletChange(e.target.value)}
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
                      {outlets.find((o) => o.id === selectedOutletId)?.name ?? "-"}
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="sales-category" className="label">
                    Kategori
                  </label>
                  <select
                    id="sales-category"
                    className="input mt-1 h-9"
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

                <div>
                  <label htmlFor="sales-search" className="label">
                    Cari Produk
                  </label>
                  <div className="relative mt-1">
                    <Search
                      size={14}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="sales-search"
                      type="search"
                      className={cn("input h-9 pl-8", search && "pr-8")}
                      placeholder="SKU atau nama..."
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

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { key: "all", label: "Semua" },
                      { key: "perishable", label: "Perishable" },
                      { key: "non_perishable", label: "Non-perishable" },
                      { key: "expiring", label: "Segera Exp" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setCatalogFilter(f.key)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-xs font-medium transition",
                        catalogFilter === f.key
                          ? "bg-red-50 text-red-700 font-semibold dark:bg-red-900/30 dark:text-red-300"
                          : "bg-slate-100 text-slate-700 hover:bg-[var(--hover)] dark:bg-slate-800/70 dark:text-slate-300",
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <label
                  htmlFor="sales-show-zero"
                  className="inline-flex cursor-pointer items-center gap-2 text-xs"
                  style={{ color: "var(--muted)" }}
                >
                  <input
                    id="sales-show-zero"
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 accent-red-700"
                    checked={showZeroStock}
                    onChange={(e) => setShowZeroStock(e.target.checked)}
                  />
                  Tampilkan stok 0
                </label>
              </div>
            </div>

            {filteredProducts.length === 0 ? (
              <EmptyState
                icon={ShoppingCart}
                title="Belum ada produk layak jual"
                description="Pastikan stok awal atau transfer sudah diterima di outlet ini, atau aktifkan opsi Tampilkan stok 0."
              />
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {filteredProducts.map((product) => {
                  const meta = metaByProduct.get(product.id);
                  const sellable = meta?.sellableQty ?? 0;
                  const expiredQty = meta?.expiredQty ?? 0;
                  const nearest = meta?.nearestExpiringBatch;
                  const hoursLeft = nearest?.expires_at
                    ? hoursUntilIso(nearest.expires_at, initialNowMs)
                    : null;
                  const isSoonExp =
                    hoursLeft !== null &&
                    hoursLeft <= product.expiry_warning_hours;
                  const cartItem = cartByProduct.get(product.id);
                  const qtyInCart = cartItem ? getCartItemTotalQty(cartItem) : 0;

                  return (
                    <div
                      key={product.id}
                      className={cn(
                        "card flex flex-col justify-between gap-2.5 p-3.5 transition",
                        qtyInCart > 0 && "ring-2 ring-brand/40",
                      )}
                    >
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm leading-tight">
                              {product.name}
                            </div>
                            <div
                              className="mt-0.5 text-[11px] tabular-nums"
                              style={{ color: "var(--muted)" }}
                            >
                              {product.sku}
                              {product.category_name
                                ? ` · ${product.category_name}`
                                : ""}
                            </div>
                          </div>
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                              sellable > 0
                                ? "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200"
                                : "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300",
                            )}
                          >
                            {sellable.toLocaleString("id-ID")} {product.unit}
                          </span>
                        </div>
                        {isSoonExp && hoursLeft !== null && (
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              {formatHoursLeftLabel(hoursLeft)}
                              {product.expiry_discount_percent > 0
                                ? ` · Saran diskon ${Math.round(product.expiry_discount_percent)}%`
                                : ""}
                            </span>
                            {sellable > 0 && (
                              <button
                                type="button"
                                className="rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/60"
                                onClick={() => {
                                  adjustFefoQty(product.id, 1);
                                  setSaleType("clearance");
                                  if (product.expiry_discount_percent > 0) {
                                    setClearanceDiscount(
                                      String(
                                        Math.round(
                                          product.expiry_discount_percent,
                                        ),
                                      ),
                                    );
                                  }
                                }}
                              >
                                Clearance
                              </button>
                            )}
                          </div>
                        )}
                        {expiredQty > 0 && (
                          <div className="text-[11px] font-medium text-red-600 dark:text-red-400">
                            {expiredQty} {product.unit} expired (dikunci dari jual)
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          className="btn-ghost h-8 px-2 text-[11px]"
                          disabled={sellable <= 0}
                          onClick={() => openBatchPicker(product.id)}
                        >
                          <Layers size={13} aria-hidden="true" />
                          Batch
                        </button>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Kurangi ${product.name}`}
                            className="btn-outline h-9 w-9 p-0"
                            disabled={qtyInCart <= 0}
                            onClick={() => adjustFefoQty(product.id, -1)}
                          >
                            <Minus size={14} aria-hidden="true" />
                          </button>
                          <span className="min-w-[2rem] text-center text-sm font-bold tabular-nums">
                            {qtyInCart}
                          </span>
                          <button
                            type="button"
                            aria-label={`Tambah ${product.name}`}
                            className="btn-primary h-9 w-9 p-0"
                            disabled={qtyInCart >= sellable}
                            onClick={() => adjustFefoQty(product.id, 1)}
                          >
                            <Plus size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <aside className="hidden lg:block sticky top-20 card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold inline-flex items-center gap-2">
                <ShoppingCart size={16} aria-hidden="true" />
                Keranjang ({cartTotalUnits.toLocaleString("id-ID")} unit)
              </h2>
              {cart.length > 0 && (
                <button
                  type="button"
                  className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                  onClick={() => setCart([])}
                >
                  Kosongkan
                </button>
              )}
            </div>
            {cartPanelContent}
          </aside>

          {cart.length > 0 && (
            <div className="lg:hidden fixed bottom-[calc(5.6rem+env(safe-area-inset-bottom,0px))] left-3 right-3 z-30">
              <button
                type="button"
                onClick={() => setMobileCartOpen(true)}
                className="btn-primary w-full justify-between px-4 h-12 rounded-2xl"
                style={{ boxShadow: "var(--shadow-popover)" }}
              >
                <span className="inline-flex items-center gap-2">
                  <ShoppingCart size={17} aria-hidden="true" />
                  Keranjang ({cart.length} produk)
                </span>
                <span className="font-bold tabular-nums">
                  {cartTotalUnits.toLocaleString("id-ID")} unit
                </span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="card p-3 sm:p-3.5">
            <div className="flex flex-wrap items-end gap-2.5">
              <div>
                <label htmlFor="hist-date" className="label">
                  Tanggal (WIB)
                </label>
                <input
                  id="hist-date"
                  type="date"
                  className="input mt-1 h-9"
                  value={historyDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    setHistoryDate(next);
                    void refreshHistory(next, historyOutletFilter);
                  }}
                />
              </div>
              <div className="space-y-1.5">
        <span className="label">Tipe Penjualan</span>
        <div
          role="tablist"
          aria-label="Tipe penjualan stok"
          className="grid grid-cols-3 gap-1 rounded-xl p-1"
          style={{ backgroundColor: "var(--hover)" }}
        >
          {(["regular", "preorder_corporate", "clearance"] as const).map(
            (type) => (
              <button
                key={type}
                type="button"
                role="tab"
                aria-selected={saleType === type}
                onClick={() => {
                  setSaleType(type);
                  if (type === "clearance" && !clearanceDiscount.trim()) {
                    const suggested = getRecommendedClearanceDiscount(
                      cart,
                      productById,
                    );
                    if (suggested > 0) {
                      setClearanceDiscount(String(Math.round(suggested)));
                    }
                  }
                }}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                  saleType === type
                    ? "bg-brand text-white"
                    : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
                )}
              >
                {type === "preorder_corporate"
                  ? "Pre-Order"
                  : SALE_TYPE_LABELS[type]}
              </button>
            ),
          )}
        </div>
        {saleType === "preorder_corporate" && (
          <p className="text-[11px]" style={{ color: "var(--muted)" }}>
            Dikecualikan dari rata-rata forecast ritel harian.
          </p>
        )}
        {saleType === "clearance" && (
          <div className="pt-1">
            <label htmlFor="sale-clearance-discount" className="label">
              Diskon Clearance (%)
            </label>
            <input
              id="sale-clearance-discount"
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="any"
              className="input mt-1 h-9 text-xs tabular-nums"
              placeholder="Mis. 20"
              value={clearanceDiscount}
              onChange={(e) => setClearanceDiscount(e.target.value)}
            />
          </div>
        )}
      </div>

      {isAdmin && (
                <div>
                  <label htmlFor="hist-outlet" className="label">
                    Outlet
                  </label>
                  <select
                    id="hist-outlet"
                    className="input mt-1 h-9"
                    value={historyOutletFilter}
                    onChange={(e) => {
                      const next = e.target.value;
                      setHistoryOutletFilter(next);
                      void refreshHistory(historyDate, next);
                    }}
                  >
                    <option value="">Semua Outlet</option>
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="button"
                className="btn-outline h-9 text-xs"
                disabled={historyLoading}
                onClick={() => void refreshHistory(historyDate, historyOutletFilter)}
              >
                {historyLoading ? "Memuat..." : "Muat Ulang"}
              </button>
            </div>
          </div>

          {historyRows.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              title="Belum ada penjualan stok"
              description="Tidak ada transaksi penjualan stok pada tanggal yang dipilih."
            />
          ) : (
            <>
              <div className="space-y-2.5 sm:hidden">
                {historyRows.map((sale) => {
                  const allowVoid = canVoidSale(sale, {
                    userId: currentUserId,
                    isAdmin,
                    myOutletId,
                    todayWibKey,
                  });
                  const totalQty = sale.items.reduce((s, it) => s + it.quantity, 0);
                  return (
                    <div key={sale.id} className="card space-y-2 p-3.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm">
                            {sale.location_name}
                          </div>
                          <div style={{ color: "var(--muted)" }}>
                            {isoToWIBDisplay(sale.occurred_at)} ·{" "}
                            {sale.created_by_name ?? "User"}
                          </div>
                        </div>
                        {sale.voided_at ? (
                          <span className="rounded-full bg-red-50 px-2.5 py-0.5 font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
                            Void
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                            Aktif
                          </span>
                        )}
                      </div>
                      <div className="rounded-xl bg-slate-50/90 p-2.5 space-y-0.5 dark:bg-slate-800/45">
                        {sale.sale_type !== "regular" && (
                          <div className="pb-1">
                            <span
                              className={cn(
                                "inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                sale.sale_type === "clearance"
                                  ? "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
                                  : "bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
                              )}
                            >
                              {sale.sale_type === "clearance"
                                ? `Clearance${sale.discount_percent > 0 ? ` -${Math.round(sale.discount_percent)}%` : ""}`
                                : "Pre-Order"}
                            </span>
                          </div>
                        )}
                        {sale.items.map((it, idx) => (
                          <div key={`${it.product_id}-${idx}`} className="flex justify-between gap-2">
                            <span className="truncate">{it.product_name}</span>
                            <strong className="shrink-0 tabular-nums">
                              {it.quantity} {it.unit}
                            </strong>
                          </div>
                        ))}
                        <div className="pt-1 border-t flex justify-between" style={{ borderColor: "var(--border)" }}>
                          <span style={{ color: "var(--muted)" }}>Total</span>
                          <strong className="tabular-nums">{totalQty} unit</strong>
                        </div>
                      </div>
                      {sale.void_reason && (
                        <div className="text-red-600 dark:text-red-400">
                          Alasan void: {sale.void_reason}
                        </div>
                      )}
                      {allowVoid && (
                        <button
                          type="button"
                          className="btn-outline h-9 w-full text-xs text-red-600 dark:text-red-400"
                          onClick={() => {
                            setVoidTarget(sale);
                            setVoidReason("");
                          }}
                        >
                          <Ban size={13} aria-hidden="true" />
                          Batalkan (Void)
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="hidden sm:block card overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Waktu (WIB)</th>
                      <th>Outlet</th>
                      <th>Item</th>
                      <th>Petugas</th>
                      <th>Status</th>
                      <th className="text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyRows.map((sale) => {
                      const allowVoid = canVoidSale(sale, {
                        userId: currentUserId,
                        isAdmin,
                        myOutletId,
                        todayWibKey,
                      });
                      return (
                        <tr key={sale.id} className="align-top">
                          <td className="tabular-nums whitespace-nowrap">
                            {isoToWIBDisplay(sale.occurred_at)}
                          </td>
                          <td>{sale.location_name}</td>
                          <td className="text-xs space-y-0.5">
                            {sale.sale_type !== "regular" && (
                              <div className="pb-0.5">
                                <span
                                  className={cn(
                                    "inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                    sale.sale_type === "clearance"
                                      ? "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
                                      : "bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
                                  )}
                                >
                                  {sale.sale_type === "clearance"
                                    ? `Clearance${sale.discount_percent > 0 ? ` -${Math.round(sale.discount_percent)}%` : ""}`
                                    : "Pre-Order"}
                                </span>
                              </div>
                            )}
                            {sale.items.map((it, idx) => (
                              <div key={`${it.product_id}-${idx}`}>
                                <strong>{it.quantity}</strong> {it.unit}{" "}
                                {it.product_name}
                              </div>
                            ))}
                            {sale.notes && (
                              <div style={{ color: "var(--muted)" }}>
                                Catatan: {sale.notes}
                              </div>
                            )}
                          </td>
                          <td style={{ color: "var(--muted)" }}>
                            {sale.created_by_name ?? "-"}
                          </td>
                          <td>
                            {sale.voided_at ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
                                  Void
                                </span>
                                {sale.void_reason && (
                                  <div
                                    className="text-[11px]"
                                    style={{ color: "var(--muted)" }}
                                  >
                                    {sale.void_reason}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                                Aktif
                              </span>
                            )}
                          </td>
                          <td className="text-right">
                            {allowVoid ? (
                              <button
                                type="button"
                                className="btn-outline h-8 px-2.5 text-xs text-red-600 dark:text-red-400"
                                onClick={() => {
                                  setVoidTarget(sale);
                                  setVoidReason("");
                                }}
                              >
                                <Ban size={13} aria-hidden="true" />
                                Void
                              </button>
                            ) : (
                              <span
                                className="text-xs"
                                style={{ color: "var(--muted)" }}
                              >
                                -
                              </span>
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
        </div>
      )}

      <Modal
        open={mobileCartOpen}
        onClose={() => setMobileCartOpen(false)}
        title={`Keranjang Penjualan (${cartTotalUnits} unit)`}
        size="md"
      >
        {cartPanelContent}
      </Modal>

      <Modal
        open={Boolean(pickerProductId)}
        onClose={() => setPickerProductId(null)}
        title={
          pickerProduct
            ? `Pilih Batch — ${pickerProduct.name}`
            : "Pilih Batch"
        }
        size="md"
      >
        {pickerProduct && pickerMeta && (
          <div className="space-y-3.5">
            <div
              role="tablist"
              className="grid grid-cols-2 gap-1 rounded-xl p-1"
              style={{ backgroundColor: "var(--hover)" }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={pickerMode === "fefo"}
                onClick={() => setPickerMode("fefo")}
                className={cn(
                  "rounded-lg py-1.5 text-xs font-semibold transition",
                  pickerMode === "fefo"
                    ? "bg-brand text-white"
                    : "text-slate-700 dark:text-slate-300",
                )}
              >
                FEFO Otomatis
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={pickerMode === "manual"}
                onClick={() => setPickerMode("manual")}
                className={cn(
                  "rounded-lg py-1.5 text-xs font-semibold transition",
                  pickerMode === "manual"
                    ? "bg-brand text-white"
                    : "text-slate-700 dark:text-slate-300",
                )}
              >
                Pilih Batch Manual
              </button>
            </div>

            {pickerMode === "fefo" ? (
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Sistem otomatis memotong batch dengan tanggal kedaluwarsa paling
                dekat terlebih dahulu (batch expired dilewati otomatis).
              </p>
            ) : (
              <div className="space-y-2">
                {pickerMeta.sellableBatches.map((batch) => (
                  <div
                    key={batch.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-slate-50/90 p-2.5 text-xs dark:bg-slate-800/45"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold">
                        Sisa {batch.remaining_qty} {pickerProduct.unit}
                      </div>
                      <div style={{ color: "var(--muted)" }}>
                        Prod {isoToWIBDisplay(batch.produced_at)}
                        {batch.expires_at
                          ? ` · Exp ${isoToWIBDisplay(batch.expires_at)}`
                          : " · Non-perishable"}
                      </div>
                    </div>
                    <div className="w-24 shrink-0">
                      <label htmlFor={`batch-qty-${batch.id}`} className="sr-only">
                        Qty dari batch
                      </label>
                      <input
                        id={`batch-qty-${batch.id}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={batch.remaining_qty}
                        step={1}
                        className="input h-9 text-right tabular-nums"
                        placeholder="0"
                        value={pickerDrafts[batch.id] ?? ""}
                        onChange={(e) =>
                          setPickerDrafts((prev) => ({
                            ...prev,
                            [batch.id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div
              className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
              style={{ borderColor: "var(--border)" }}
            >
              <button
                type="button"
                className="btn-outline"
                onClick={() => setPickerProductId(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={applyBatchPicker}
              >
                Terapkan
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(voidTarget)}
        onClose={() => !voidBusy && setVoidTarget(null)}
        title="Batalkan Transaksi Penjualan (Void)"
        size="md"
      >
        {voidTarget && (
          <div className="space-y-3.5">
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Stok dari transaksi{" "}
              <strong className="text-[color:var(--fg)]">
                {voidTarget.location_name}
              </strong>{" "}
              ({isoToWIBDisplay(voidTarget.occurred_at)}) akan dikembalikan ke
              batch asalnya.
            </p>
            <div>
              <label htmlFor="void-reason" className="label">
                Alasan pembatalan (opsional)
              </label>
              <textarea
                id="void-reason"
                rows={2}
                maxLength={300}
                className="input mt-1"
                placeholder="Mis. salah input jumlah atau produk..."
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
                type="button"
                className="btn-primary bg-red-700 hover:bg-red-800"
                disabled={voidBusy}
                onClick={handleConfirmVoid}
              >
                {voidBusy ? "Memproses..." : "Ya, Batalkan Transaksi"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
