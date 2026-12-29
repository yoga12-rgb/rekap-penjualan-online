"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { RotateCcw, Save, Search, SlidersHorizontal, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { BackToTop } from "@/components/ui/BackToTop";
import { toast } from "@/components/Toast";
import { formatIDR } from "@/lib/utils";
import { formatDateKeyID, isoToWIBDateKey } from "@/lib/date";
import { bulkSaveProductCatalog, createProduct, deleteProduct, updateProduct } from "./actions";
import {
  applyBulkAdjustmentToPriceEdits,
  buildBulkAdjustmentPreview,
  buildBulkSavePayload,
  buildSavedPriceMap,
  clearProductEditsForIds,
  computeDirtyProductIds,
  countDirtyCells,
  formatNumberInput,
  getEffectiveMerchantPriceRaw,
  getEffectiveProductFieldNumber,
  getEffectiveProductFieldRaw,
  isMerchantPriceDirty,
  isProductFieldDirty,
  onlyDigits,
  parseNumberInput,
  pruneMatchingProductFieldEdit,
  setMerchantPriceEdit,
  setProductFieldEdit,
  type BulkAdjustmentPreviewRow,
  type BulkPriceMode,
  type BulkPriceRounding,
  type BulkPriceSource,
  type PriceEditsMap,
  type ProductCatalogMerchant,
  type ProductCatalogPriceRow,
  type ProductCatalogRow,
  type ProductEditsMap,
} from "./productCatalogUtils";

type Row = ProductCatalogRow;
type Merchant = ProductCatalogMerchant;
type PriceRow = ProductCatalogPriceRow;

function parsePercentAmount(raw: string): number {
  const cleaned = raw.replace(",", ".").replace(/[^0-9.]/g, "");
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.min(num, 1000) : 0;
}

function sanitizePercentInput(raw: string): string {
  const cleaned = raw.replace(/[^\d.,]/g, "");
  const normalized = cleaned.replace(",", ".");
  const dotIdx = normalized.indexOf(".");
  if (dotIdx === -1) return cleaned;
  const intPart = normalized.slice(0, dotIdx);
  const decPart = normalized.slice(dotIdx + 1).replace(/\./g, "").slice(0, 2);
  return `${intPart}${cleaned.includes(",") ? "," : "."}${decPart}`;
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
        className="min-w-0 flex-1 bg-transparent px-3 py-2 text-base sm:text-sm tabular-nums outline-none"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(formatNumberInput(e.target.value))}
        required={required}
      />
    </div>
  );
}

function InlineCurrencyInput({
  id,
  value,
  onChange,
  onBlur,
  placeholder,
  ariaLabel,
  dirty = false,
  disabled = false,
  prefix,
  align = "right",
  textClassName = "",
  compact = false,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  dirty?: boolean;
  disabled?: boolean;
  prefix?: string;
  align?: "left" | "right";
  textClassName?: string;
  compact?: boolean;
}) {
  const formatted = formatNumberInput(value);
  const borderClass = dirty
    ? "border-amber-400 dark:border-amber-500 bg-amber-50/60 dark:bg-amber-950/25"
    : "";

  return (
    <div
      className={`flex w-full overflow-hidden rounded-xl border transition-colors focus-within:border-brand focus-within:ring-2 focus-within:ring-red-100 dark:focus-within:ring-red-900/30 ${compact ? "h-8" : "h-10 sm:h-9"} ${disabled ? "opacity-60" : ""} ${borderClass}`}
      style={
        dirty
          ? { color: "var(--fg)" }
          : {
              backgroundColor: "var(--bg)",
              borderColor: "var(--border)",
              color: "var(--fg)",
            }
      }
    >
      {prefix && (
        <span
          className={`flex shrink-0 items-center border-r font-medium ${compact ? "px-1.5 text-[11px]" : "px-2.5 text-xs"}`}
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          {prefix}
        </span>
      )}
      <input
        id={id}
        aria-label={ariaLabel}
        className={`min-w-0 flex-1 bg-transparent tabular-nums outline-none ${compact ? "px-2 py-0.5 text-sm" : "px-2.5 py-1.5 text-base sm:text-sm"} ${align === "right" ? "text-right" : "text-left"} ${textClassName}`}
        inputMode="numeric"
        value={formatted}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
    </div>
  );
}

function ProductForm({
  editing,
  pending,
  onSubmit,
  onCancel,
}: {
  editing: Row | null;
  pending: boolean;
  onSubmit: (form: HTMLFormElement) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(editing?.name ?? "");
  const [hpp, setHpp] = useState(() =>
    editing?.hpp != null ? formatNumberInput(editing.hpp) : "",
  );
  const [basePrice, setBasePrice] = useState(() =>
    editing?.base_price != null ? formatNumberInput(editing.base_price) : "",
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(e.currentTarget);
      }}
      className="space-y-3"
    >
      <div>
        <label htmlFor="product-name" className="label">
          Nama Produk/Varian
        </label>
        <input
          id="product-name"
          name="name"
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoFocus
        />
      </div>
      <div>
        <label htmlFor="product-hpp" className="label">
          HPP (Modal Dasar)
        </label>
        <CurrencyInput
          id="product-hpp"
          value={hpp}
          onChange={setHpp}
          required
        />
        <input type="hidden" name="hpp" value={parseNumberInput(hpp)} />
      </div>
      <div>
        <label htmlFor="product-base-price" className="label">
          Harga Jual (Default)
        </label>
        <CurrencyInput
          id="product-base-price"
          value={basePrice}
          onChange={setBasePrice}
          required
        />
        <input type="hidden" name="base_price" value={parseNumberInput(basePrice)} />
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          Dipakai jika harga khusus merchant belum diisi.
        </p>
      </div>
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button
          type="button"
          className="btn-outline"
          onClick={onCancel}
          disabled={pending}
        >
          Batal
        </button>
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Menyimpan..." : "Simpan"}
        </button>
      </div>
    </form>
  );
}

function BulkPriceAdjustModal({
  open,
  onClose,
  rows,
  filteredRows,
  searchActive,
  merchants,
  savedPriceMap,
  productEdits,
  priceEdits,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  rows: Row[];
  filteredRows: Row[];
  searchActive: boolean;
  merchants: Merchant[];
  savedPriceMap: Map<string, number>;
  productEdits: ProductEditsMap;
  priceEdits: PriceEditsMap;
  onApply: (merchantId: string, preview: BulkAdjustmentPreviewRow[]) => void;
}) {
  const [merchantId, setMerchantId] = useState(merchants[0]?.id ?? "");
  const [scope, setScope] = useState<"all" | "filtered">(searchActive ? "filtered" : "all");
  const [source, setSource] = useState<BulkPriceSource>("base_price");
  const [mode, setMode] = useState<BulkPriceMode>("percent_add");
  const [direction, setDirection] = useState<"increase" | "decrease">("increase");
  const [amountInput, setAmountInput] = useState("");
  const [rounding, setRounding] = useState<BulkPriceRounding>("500");

  const effectiveScope = searchActive ? scope : "all";
  const targetRows = effectiveScope === "filtered" ? filteredRows : rows;
  const activeMerchantId = merchants.some((m) => m.id === merchantId)
    ? merchantId
    : (merchants[0]?.id ?? "");
  const activeMerchant = merchants.find((m) => m.id === activeMerchantId);

  const signedAmount = useMemo(() => {
    if (source === "reset_fallback") return 0;
    const rawMagnitude =
      mode === "fixed_add"
        ? Number(onlyDigits(amountInput) || "0")
        : parsePercentAmount(amountInput);
    return direction === "decrease" ? -rawMagnitude : rawMagnitude;
  }, [amountInput, direction, mode, source]);

  const preview = useMemo(() => {
    if (!activeMerchantId) return [];
    return buildBulkAdjustmentPreview({
      rows: targetRows,
      merchantId: activeMerchantId,
      savedPriceMap,
      productEdits,
      priceEdits,
      source,
      mode,
      amount: signedAmount,
      rounding,
    });
  }, [
    activeMerchantId,
    mode,
    priceEdits,
    productEdits,
    rounding,
    savedPriceMap,
    signedAmount,
    source,
    targetRows,
  ]);

  const changedRows = useMemo(
    () => preview.filter((item) => item.changed),
    [preview],
  );
  const changedCount = changedRows.length;

  const displayedPreview = useMemo(() => {
    const sourceList = changedRows.length > 0 ? changedRows : preview;
    return sourceList.slice(0, 10);
  }, [changedRows, preview]);
  const hiddenCount =
    (changedRows.length > 0 ? changedRows.length : preview.length) - displayedPreview.length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Ubah Harga Massal per Merchant"
      size="lg"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="bulk-merchant" className="label">
              Merchant Tujuan
            </label>
            <select
              id="bulk-merchant"
              className="input"
              value={activeMerchantId}
              onChange={(e) => setMerchantId(e.target.value)}
            >
              {merchants.map((merchant) => (
                <option key={merchant.id} value={merchant.id}>
                  {merchant.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="bulk-source" className="label">
              Dasar Perhitungan
            </label>
            <select
              id="bulk-source"
              className="input"
              value={source}
              onChange={(e) => setSource(e.target.value as BulkPriceSource)}
            >
              <option value="base_price">Dari Harga Default</option>
              <option value="current_merchant">Dari Harga Merchant Saat Ini</option>
              <option value="reset_fallback">Reset ke Fallback Default</option>
            </select>
          </div>
        </div>

        {searchActive && (
          <div className="space-y-1.5">
            <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>
              Cakupan Produk
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={
                  effectiveScope === "filtered"
                    ? "btn-primary h-8 px-3 text-xs"
                    : "btn-outline h-8 px-3 text-xs"
                }
                onClick={() => setScope("filtered")}
              >
                Hasil Pencarian ({filteredRows.length} produk)
              </button>
              <button
                type="button"
                className={
                  effectiveScope === "all"
                    ? "btn-primary h-8 px-3 text-xs"
                    : "btn-outline h-8 px-3 text-xs"
                }
                onClick={() => setScope("all")}
              >
                Semua Produk ({rows.length} produk)
              </button>
            </div>
          </div>
        )}

        {source === "current_merchant" && (
          <div
            className="rounded-xl border p-2.5 text-xs"
            style={{ borderColor: "var(--border)", color: "var(--muted)" }}
          >
            Produk tanpa harga khusus merchant akan menggunakan Harga Default sebagai dasar.
          </div>
        )}

        {source !== "reset_fallback" && (
          <div className="space-y-3 rounded-xl bg-slate-50/90 p-3.5 dark:bg-slate-800/45">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <div className="label">Arah</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    className={
                      direction === "increase"
                        ? "btn-primary h-10 sm:h-9 px-2 text-xs"
                        : "btn-outline h-10 sm:h-9 px-2 text-xs"
                    }
                    onClick={() => setDirection("increase")}
                  >
                    + Naik
                  </button>
                  <button
                    type="button"
                    className={
                      direction === "decrease"
                        ? "btn-primary h-10 sm:h-9 px-2 text-xs"
                        : "btn-outline h-10 sm:h-9 px-2 text-xs"
                    }
                    onClick={() => setDirection("decrease")}
                  >
                    - Turun
                  </button>
                </div>
              </div>

              <div>
                <div className="label">Tipe Penyesuaian</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    className={
                      mode === "percent_add"
                        ? "btn-primary h-10 sm:h-9 px-2 text-xs"
                        : "btn-outline h-10 sm:h-9 px-2 text-xs"
                    }
                    onClick={() => {
                      setMode("percent_add");
                      setAmountInput("");
                    }}
                  >
                    Persen (%)
                  </button>
                  <button
                    type="button"
                    className={
                      mode === "fixed_add"
                        ? "btn-primary h-10 sm:h-9 px-2 text-xs"
                        : "btn-outline h-10 sm:h-9 px-2 text-xs"
                    }
                    onClick={() => {
                      setMode("fixed_add");
                      setAmountInput("");
                    }}
                  >
                    Nominal (Rp)
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="bulk-amount" className="label">
                  Nilai {mode === "percent_add" ? "(%)" : "(Rp)"}
                </label>
                {mode === "fixed_add" ? (
                  <InlineCurrencyInput
                    id="bulk-amount"
                    value={amountInput}
                    onChange={(val) => setAmountInput(onlyDigits(val))}
                    placeholder="5.000"
                    prefix="Rp"
                  />
                ) : (
                  <div
                    className="flex h-10 sm:h-9 w-full overflow-hidden rounded-xl border focus-within:border-brand focus-within:ring-2 focus-within:ring-red-100 dark:focus-within:ring-red-900/30"
                    style={{
                      backgroundColor: "var(--bg)",
                      borderColor: "var(--border)",
                      color: "var(--fg)",
                    }}
                  >
                    <input
                      id="bulk-amount"
                      className="min-w-0 flex-1 bg-transparent px-3 py-1.5 text-right text-base sm:text-sm tabular-nums outline-none"
                      inputMode="decimal"
                      value={amountInput}
                      placeholder="20"
                      onChange={(e) => setAmountInput(sanitizePercentInput(e.target.value))}
                    />
                    <span
                      className="flex shrink-0 items-center border-l px-2.5 text-xs font-medium"
                      style={{ borderColor: "var(--border)", color: "var(--muted)" }}
                    >
                      %
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                Pembulatan Harga
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { value: "none", label: "Tanpa bulatkan" },
                    { value: "500", label: "Terdekat Rp 500" },
                    { value: "1000", label: "Terdekat Rp 1.000" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={
                      rounding === opt.value
                        ? "btn-primary h-8 px-3 text-xs"
                        : "btn-outline h-8 px-3 text-xs"
                    }
                    onClick={() => setRounding(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold">Pratinjau Perubahan</div>
            <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
              {changedCount} dari {preview.length} produk akan berubah
              {activeMerchant ? ` (${activeMerchant.name})` : ""}
            </div>
          </div>

          <div
            className="overflow-x-auto rounded-xl border"
            style={{ borderColor: "var(--border)" }}
          >
            <table className="table text-xs min-w-[420px]">
              <thead className="bg-slate-100 dark:bg-slate-800">
                <tr>
                  <th>Produk</th>
                  <th className="text-right">Sebelum</th>
                  <th className="text-right">Sesudah</th>
                  <th className="text-right">Selisih</th>
                </tr>
              </thead>
              <tbody>
                {displayedPreview.map((item) => {
                  const delta = item.delta ?? 0;
                  const deltaClass = !item.changed
                    ? "text-slate-500 dark:text-slate-400"
                    : delta > 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : delta < 0
                        ? "text-red-600 dark:text-red-400"
                        : "text-amber-700 dark:text-amber-400";
                  return (
                    <tr key={item.productId}>
                      <td className="font-medium">{item.name}</td>
                      <td className="text-right tabular-nums whitespace-nowrap">
                        {item.before == null ? (
                          <span style={{ color: "var(--muted)" }}>
                            Default ({formatIDR(item.effectiveBasePrice)})
                          </span>
                        ) : (
                          formatIDR(item.before)
                        )}
                      </td>
                      <td className="text-right tabular-nums whitespace-nowrap font-semibold">
                        {item.after == null ? (
                          <span className="text-amber-700 dark:text-amber-400">
                            Fallback ({formatIDR(item.effectiveBasePrice)})
                          </span>
                        ) : (
                          formatIDR(item.after)
                        )}
                      </td>
                      <td className={`text-right tabular-nums whitespace-nowrap font-medium ${deltaClass}`}>
                        {!item.changed
                          ? "Tetap"
                          : delta === 0
                            ? "Reset"
                            : `${delta > 0 ? "+" : "-"}${formatIDR(Math.abs(delta))}`}
                      </td>
                    </tr>
                  );
                })}
                {!displayedPreview.length && (
                  <tr>
                    <td colSpan={4} className="py-4 text-center" style={{ color: "var(--muted)" }}>
                      Tidak ada produk dalam cakupan ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {hiddenCount > 0 && (
            <div className="text-[11px]" style={{ color: "var(--muted)" }}>
              + {hiddenCount} produk lainnya ikut{" "}
              {changedRows.length > 0 ? "berubah" : "dalam pratinjau"}.
            </div>
          )}
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          Perubahan akan masuk ke draft dulu agar bisa dicek sebelum disimpan ke database.
        </div>

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button type="button" className="btn-outline" onClick={onClose}>
            Batal
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={changedCount === 0 || !activeMerchantId}
            onClick={() => onApply(activeMerchantId, preview)}
          >
            Terapkan ke Draft ({changedCount} produk)
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function ProductsClient({
  rows,
  merchants,
  prices,
}: {
  rows: Row[];
  merchants: Merchant[];
  prices: PriceRow[];
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkModalKey, setBulkModalKey] = useState(0);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const [productEdits, setProductEdits] = useState<ProductEditsMap>({});
  const [priceEdits, setPriceEdits] = useState<PriceEditsMap>({});
  const [search, setSearch] = useState("");
  const [onlyDirty, setOnlyDirty] = useState(false);
  const [savingScope, setSavingScope] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const savedPriceMap = useMemo(() => buildSavedPriceMap(prices), [prices]);

  const dirtyProductIds = useMemo(
    () => computeDirtyProductIds(rows, merchants, savedPriceMap, productEdits, priceEdits),
    [rows, merchants, savedPriceMap, productEdits, priceEdits],
  );
  const dirtyProductSet = useMemo(() => new Set(dirtyProductIds), [dirtyProductIds]);
  const dirtyCellCount = useMemo(
    () => countDirtyCells(rows, merchants, savedPriceMap, productEdits, priceEdits),
    [rows, merchants, savedPriceMap, productEdits, priceEdits],
  );

  const trimmedSearch = search.trim().toLowerCase();
  const searchActive = trimmedSearch.length > 0;
  const effectiveOnlyDirty = onlyDirty && dirtyProductSet.size > 0;

  const filteredBySearch = useMemo(() => {
    if (!searchActive) return rows;
    return rows.filter((row) => row.name.toLowerCase().includes(trimmedSearch));
  }, [rows, searchActive, trimmedSearch]);

  const visibleRows = useMemo(() => {
    if (!effectiveOnlyDirty) return filteredBySearch;
    return filteredBySearch.filter((row) => dirtyProductSet.has(row.id));
  }, [dirtyProductSet, effectiveOnlyDirty, filteredBySearch]);

  useEffect(() => {
    if (dirtyProductIds.length === 0) return;
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirtyProductIds.length]);

  const isBusy = pending || savingScope !== null;

  function openCreate() {
    setEditing(null);
    setOpen(true);
  }

  function openEdit(r: Row) {
    setEditing(r);
    setOpen(true);
  }

  function openBulkModal() {
    setBulkModalKey((k) => k + 1);
    setBulkOpen(true);
  }

  function handleProductFieldChange(row: Row, field: "hpp" | "base_price", raw: string) {
    setProductEdits((current) => setProductFieldEdit(current, row, field, raw));
  }

  function handleProductFieldBlur(row: Row, field: "hpp" | "base_price") {
    setProductEdits((current) => pruneMatchingProductFieldEdit(current, row, field));
  }

  function handleMerchantPriceChange(productId: string, merchantId: string, raw: string) {
    setPriceEdits((current) =>
      setMerchantPriceEdit(current, productId, merchantId, savedPriceMap, raw),
    );
  }

  function handleApplyBulk(merchantId: string, preview: BulkAdjustmentPreviewRow[]) {
    const changedCount = preview.filter((item) => item.changed).length;
    setPriceEdits((current) =>
      applyBulkAdjustmentToPriceEdits(current, merchantId, preview, savedPriceMap),
    );
    setBulkOpen(false);
    const merchantName = merchants.find((m) => m.id === merchantId)?.name ?? "merchant";
    toast(
      `${changedCount} harga ${merchantName} masuk ke draft. Cek kembali lalu klik "Simpan Semua".`,
      "success",
    );
  }

  function saveProductIds(targetIds: string[], singleProductName?: string) {
    if (targetIds.length === 0) return;
    const payload = buildBulkSavePayload(
      targetIds,
      rows,
      merchants,
      savedPriceMap,
      productEdits,
      priceEdits,
    );
    if (payload.products.length === 0 && payload.prices.length === 0) return;

    const scopeKey = singleProductName ? targetIds[0] : "all";
    setSavingScope(scopeKey);
    start(async () => {
      const res = await bulkSaveProductCatalog(payload);
      setSavingScope(null);
      if ("error" in res && res.error) {
        toast(res.error, "error");
        return;
      }
      setProductEdits((current) => {
        const next = { ...current };
        for (const id of targetIds) {
          delete next[id];
        }
        return next;
      });
      setPriceEdits((current) => {
        const cleared = clearProductEditsForIds({}, current, targetIds);
        return cleared.priceEdits;
      });
      toast(
        singleProductName
          ? `Perubahan ${singleProductName} tersimpan`
          : `${targetIds.length} produk berhasil disimpan sekaligus`,
        "success",
      );
    });
  }

  function handleDiscardAll() {
    setProductEdits({});
    setPriceEdits({});
    setOnlyDirty(false);
    setConfirmDiscardOpen(false);
    toast("Semua perubahan draft dibatalkan", "info");
  }

  async function onSubmit(form: HTMLFormElement) {
    const fd = new FormData(form);
    const editingId = editing?.id ?? null;
    setSavingScope("crud");
    start(async () => {
      const res = editingId ? await updateProduct(editingId, fd) : await createProduct(fd);
      setSavingScope(null);
      if ("error" in res && res.error) {
        toast(res.error, "error");
        return;
      }
      if (editingId) {
        setProductEdits((current) => {
          if (!Object.prototype.hasOwnProperty.call(current, editingId)) return current;
          const next = { ...current };
          delete next[editingId];
          return next;
        });
      }
      toast("Tersimpan", "success");
      setOpen(false);
    });
  }

  function onConfirmDelete() {
    if (!deleting) return;
    const deletingId = deleting.id;
    setSavingScope("crud");
    start(async () => {
      const res = await deleteProduct(deletingId);
      setSavingScope(null);
      setDeleting(null);
      if ("error" in res && res.error) {
        toast(res.error, "error");
        return;
      }
      setProductEdits((current) => {
        if (!Object.prototype.hasOwnProperty.call(current, deletingId)) return current;
        const next = { ...current };
        delete next[deletingId];
        return next;
      });
      setPriceEdits((current) => {
        const cleared = clearProductEditsForIds({}, current, [deletingId]);
        return cleared.priceEdits;
      });
      toast("Dihapus", "success");
    });
  }

  return (
    <div className={`space-y-4 ${dirtyProductIds.length > 0 ? "pb-28 lg:pb-24" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Master Produk & Varian</h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Edit HPP, harga default, dan harga merchant langsung di tabel lalu klik Simpan Semua.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-outline h-10 sm:h-9 px-3 text-sm inline-flex items-center gap-1.5"
            onClick={openBulkModal}
            disabled={merchants.length === 0 || rows.length === 0 || isBusy}
          >
            <SlidersHorizontal size={15} />
            <span>Ubah Harga Massal</span>
          </button>
          <button
            type="button"
            className="btn-primary h-10 sm:h-9 px-3 text-sm"
            onClick={openCreate}
            disabled={isBusy}
          >
            + Tambah Produk
          </button>
        </div>
      </div>

      {/* Search & filter toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
          />
          <input
            type="search"
            className="input pl-9 pr-9"
            placeholder="Cari nama produk atau varian..."
            aria-label="Cari produk"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-500 hover:bg-[var(--hover)] dark:text-slate-400"
              aria-label="Hapus pencarian"
              onClick={() => setSearch("")}
            >
              <X size={14} />
            </button>
          )}
        </div>

        {dirtyProductIds.length > 0 && (
          <button
            type="button"
            aria-pressed={effectiveOnlyDirty}
            className={
              effectiveOnlyDirty
                ? "btn-primary h-10 sm:h-9 px-3 text-xs whitespace-nowrap"
                : "btn-outline h-10 sm:h-9 px-3 text-xs whitespace-nowrap border-amber-400 text-amber-700 dark:border-amber-600 dark:text-amber-400"
            }
            onClick={() => setOnlyDirty((v) => !v)}
          >
            Hanya yang diubah ({dirtyProductIds.length})
          </button>
        )}

        <div className="text-xs whitespace-nowrap" style={{ color: "var(--muted)" }}>
          Menampilkan {visibleRows.length} dari {rows.length} produk
        </div>
      </div>

      {/* Mobile & tablet cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
        {visibleRows.map((row) => {
          const dirty = dirtyProductSet.has(row.id);
          const hppDirty = isProductFieldDirty(row, "hpp", productEdits);
          const baseDirty = isProductFieldDirty(row, "base_price", productEdits);
          const effectiveBase = getEffectiveProductFieldNumber(row, "base_price", productEdits);
          const isSavingRow = savingScope === row.id;

          return (
            <div
              key={row.id}
              className={`card p-3 space-y-3 ${dirty ? "border-amber-300 dark:border-amber-700/70 bg-amber-50/30 dark:bg-amber-950/15" : ""}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold leading-tight">{row.name}</span>
                    {dirty && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                        Diubah
                      </span>
                    )}
                  </div>
                  <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                    Dibuat {formatDateKeyID(isoToWIBDateKey(row.created_at))}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    className="btn-ghost h-9 sm:h-8 px-2.5 text-xs"
                    onClick={() => openEdit(row)}
                    disabled={isBusy}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn-ghost text-red-600 dark:text-red-400 h-9 sm:h-8 px-2.5 text-xs"
                    onClick={() => setDeleting(row)}
                    disabled={isBusy}
                  >
                    Hapus
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label
                    htmlFor={`mobile-hpp-${row.id}`}
                    className="mb-1 block font-medium text-amber-700 dark:text-amber-400"
                  >
                    HPP (Modal)
                  </label>
                  <InlineCurrencyInput
                    id={`mobile-hpp-${row.id}`}
                    value={getEffectiveProductFieldRaw(row, "hpp", productEdits)}
                    onChange={(val) => handleProductFieldChange(row, "hpp", val)}
                    onBlur={() => handleProductFieldBlur(row, "hpp")}
                    placeholder="0"
                    prefix="Rp"
                    dirty={hppDirty}
                    disabled={isBusy}
                    textClassName="font-semibold text-amber-700 dark:text-amber-400"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`mobile-base-${row.id}`}
                    className="mb-1 block font-medium"
                    style={{ color: "var(--muted)" }}
                  >
                    Harga Default
                  </label>
                  <InlineCurrencyInput
                    id={`mobile-base-${row.id}`}
                    value={getEffectiveProductFieldRaw(row, "base_price", productEdits)}
                    onChange={(val) => handleProductFieldChange(row, "base_price", val)}
                    onBlur={() => handleProductFieldBlur(row, "base_price")}
                    placeholder="0"
                    prefix="Rp"
                    dirty={baseDirty}
                    disabled={isBusy}
                    textClassName="font-semibold"
                  />
                </div>
              </div>

              {merchants.length > 0 && (
                <div className="grid grid-cols-1 gap-2">
                  {merchants.map((merchant) => {
                    const value = getEffectiveMerchantPriceRaw(
                      row.id,
                      merchant.id,
                      savedPriceMap,
                      priceEdits,
                    );
                    const cellDirty = isMerchantPriceDirty(
                      row.id,
                      merchant.id,
                      savedPriceMap,
                      priceEdits,
                    );
                    const inputId = `mobile-price-${row.id}-${merchant.id}`;
                    return (
                      <div key={merchant.id}>
                        <label
                          htmlFor={inputId}
                          className="mb-0.5 block text-xs font-medium"
                          style={{ color: "var(--muted)" }}
                        >
                          Harga {merchant.name}
                        </label>
                        <InlineCurrencyInput
                          id={inputId}
                          value={value}
                          placeholder={`Default ${formatNumberInput(effectiveBase)}`}
                          prefix="Rp"
                          dirty={cellDirty}
                          disabled={isBusy}
                          onChange={(val) => handleMerchantPriceChange(row.id, merchant.id, val)}
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  className={
                    dirty
                      ? "btn-primary h-9 px-3 text-xs w-full"
                      : "btn-outline h-9 px-3 text-xs w-full"
                  }
                  onClick={() => saveProductIds([row.id], row.name)}
                  disabled={!dirty || isBusy}
                >
                  {isSavingRow
                    ? "Menyimpan..."
                    : dirty
                      ? "Simpan Baris Ini"
                      : "Tidak Ada Perubahan"}
                </button>
              </div>
            </div>
          );
        })}

        {!visibleRows.length && (
          <div className="card p-3 md:col-span-2">
            <EmptyState
              title={rows.length === 0 ? "Belum ada data" : "Produk tidak ditemukan"}
              description={
                rows.length === 0
                  ? "Belum ada produk atau varian."
                  : "Coba ubah kata kunci pencarian atau matikan filter perubahan."
              }
            />
          </div>
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden lg:block card overflow-auto max-h-[calc(100vh-280px)]">
        <table className="table min-w-[960px]">
          <thead className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 shadow-sm">
            <tr>
              <th className="min-w-44">Produk</th>
              <th className="text-right min-w-36">HPP (Modal)</th>
              <th className="text-right min-w-36">Harga Jual Default</th>
              {merchants.map((merchant) => (
                <th key={merchant.id} className="text-right min-w-36">
                  {merchant.name}
                </th>
              ))}
              <th className="text-right min-w-44">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => {
              const dirty = dirtyProductSet.has(row.id);
              const hppDirty = isProductFieldDirty(row, "hpp", productEdits);
              const baseDirty = isProductFieldDirty(row, "base_price", productEdits);
              const effectiveBase = getEffectiveProductFieldNumber(row, "base_price", productEdits);
              const isSavingRow = savingScope === row.id;

              return (
                <tr
                  key={row.id}
                  className={dirty ? "bg-amber-50/40 dark:bg-amber-950/15" : undefined}
                >
                  <td className="py-1.5 align-middle">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium leading-tight">{row.name}</span>
                      {dirty && (
                        <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                          Diubah
                        </span>
                      )}
                    </div>
                    <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                      Dibuat {formatDateKeyID(isoToWIBDateKey(row.created_at))}
                    </div>
                  </td>

                  <td className="text-right py-1.5 align-top">
                    <InlineCurrencyInput
                      ariaLabel={`HPP ${row.name}`}
                      value={getEffectiveProductFieldRaw(row, "hpp", productEdits)}
                      onChange={(val) => handleProductFieldChange(row, "hpp", val)}
                      onBlur={() => handleProductFieldBlur(row, "hpp")}
                      placeholder="0"
                      prefix="Rp"
                      compact
                      dirty={hppDirty}
                      disabled={isBusy}
                      textClassName="font-medium text-amber-700 dark:text-amber-400"
                    />
                  </td>

                  <td className="text-right py-1.5 align-top">
                    <InlineCurrencyInput
                      ariaLabel={`Harga default ${row.name}`}
                      value={getEffectiveProductFieldRaw(row, "base_price", productEdits)}
                      onChange={(val) => handleProductFieldChange(row, "base_price", val)}
                      onBlur={() => handleProductFieldBlur(row, "base_price")}
                      placeholder="0"
                      prefix="Rp"
                      compact
                      dirty={baseDirty}
                      disabled={isBusy}
                      textClassName="font-medium"
                    />
                  </td>

                  {merchants.map((merchant) => {
                    const value = getEffectiveMerchantPriceRaw(
                      row.id,
                      merchant.id,
                      savedPriceMap,
                      priceEdits,
                    );
                    const cellDirty = isMerchantPriceDirty(
                      row.id,
                      merchant.id,
                      savedPriceMap,
                      priceEdits,
                    );
                    return (
                      <td key={merchant.id} className="text-right align-top py-1.5">
                        <InlineCurrencyInput
                          ariaLabel={`Harga ${row.name} di ${merchant.name}`}
                          value={value}
                          placeholder={formatNumberInput(effectiveBase)}
                          compact
                          dirty={cellDirty}
                          disabled={isBusy}
                          onChange={(val) => handleMerchantPriceChange(row.id, merchant.id, val)}
                        />
                        {!value && (
                          <div
                            className="mt-0.5 text-[10px] leading-none"
                            style={{ color: "var(--muted)" }}
                          >
                            fallback {formatIDR(effectiveBase)}
                          </div>
                        )}
                      </td>
                    );
                  })}

                  <td className="text-right whitespace-nowrap py-1.5 align-middle">
                    <button
                      type="button"
                      className={`${dirty ? "btn-primary" : "btn-outline"} mr-1 h-8 px-2.5 py-0.5 text-xs`}
                      onClick={() => saveProductIds([row.id], row.name)}
                      disabled={!dirty || isBusy}
                    >
                      {isSavingRow ? "Menyimpan..." : "Simpan"}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost h-8 px-2.5 py-0.5 text-xs"
                      onClick={() => openEdit(row)}
                      disabled={isBusy}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn-ghost text-red-600 dark:text-red-400 h-8 px-2.5 py-0.5 text-xs"
                      onClick={() => setDeleting(row)}
                      disabled={isBusy}
                    >
                      Hapus
                    </button>
                  </td>
                </tr>
              );
            })}

            {!visibleRows.length && (
              <tr>
                <td colSpan={4 + merchants.length}>
                  <EmptyState
                    title={rows.length === 0 ? "Belum ada data" : "Produk tidak ditemukan"}
                    description={
                      rows.length === 0
                        ? "Belum ada produk atau varian."
                        : "Coba ubah kata kunci pencarian atau matikan filter perubahan."
                    }
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Floating batch save bar */}
      {dirtyProductIds.length > 0 && (
        <div className="pointer-events-none fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] z-40 lg:bottom-5">
          <div
            className="pointer-events-auto mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 px-4 py-3 shadow-xl dark:border-amber-700/80"
            style={{ backgroundColor: "var(--card)" }}
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                {dirtyProductIds.length} produk memiliki perubahan belum disimpan
              </div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Total {dirtyCellCount} kolom berubah (tersimpan dalam 1 kali kirim)
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                className="btn-outline h-9 px-3 text-xs inline-flex items-center gap-1.5"
                onClick={() => setConfirmDiscardOpen(true)}
                disabled={isBusy}
              >
                <RotateCcw size={14} />
                <span>Batalkan</span>
              </button>
              <button
                type="button"
                className="btn-primary h-9 px-3.5 text-xs inline-flex items-center gap-1.5"
                onClick={() => saveProductIds(dirtyProductIds)}
                disabled={isBusy}
              >
                <Save size={14} />
                <span>
                  {savingScope === "all"
                    ? "Menyimpan..."
                    : `Simpan Semua (${dirtyProductIds.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={open}
        onClose={() => {
          if (!isBusy) setOpen(false);
        }}
        title={editing ? "Edit Produk" : "Tambah Produk"}
      >
        <ProductForm
          key={editing?.id ?? "create"}
          editing={editing}
          pending={savingScope === "crud"}
          onSubmit={onSubmit}
          onCancel={() => setOpen(false)}
        />
      </Modal>

      <BulkPriceAdjustModal
        key={bulkModalKey}
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        rows={rows}
        filteredRows={filteredBySearch}
        searchActive={searchActive}
        merchants={merchants}
        savedPriceMap={savedPriceMap}
        productEdits={productEdits}
        priceEdits={priceEdits}
        onApply={handleApplyBulk}
      />

      <ConfirmDialog
        open={confirmDiscardOpen}
        onClose={() => setConfirmDiscardOpen(false)}
        onConfirm={handleDiscardAll}
        title="Batalkan Semua Perubahan?"
        confirmText="Ya, Batalkan"
        cancelText="Kembali"
        danger={false}
        message={
          <>
            Semua perubahan draft pada <b>{dirtyProductIds.length} produk</b> ({dirtyCellCount}{" "}
            kolom) yang belum disimpan akan dibuang.
          </>
        }
      />

      <ConfirmDialog
        open={!!deleting}
        onClose={() => {
          if (!isBusy) setDeleting(null);
        }}
        onConfirm={onConfirmDelete}
        title="Hapus Produk"
        message={
          <>
            Produk <b>&quot;{deleting?.name}&quot;</b> akan dihapus beserta harga per
            merchant-nya.
          </>
        }
        busy={savingScope === "crud"}
      />
      <BackToTop
        bottomOffsetClass={
          dirtyProductIds.length > 0
            ? "bottom-[calc(11.25rem+env(safe-area-inset-bottom,0px))] lg:bottom-24"
            : undefined
        }
      />
    </div>
  );
}
