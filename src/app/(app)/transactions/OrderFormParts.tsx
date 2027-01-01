"use client";

import { useState, type ReactNode, type RefObject } from "react";
import { Loader2, Minus, Plus, Store, Trash2 } from "lucide-react";
import { Combobox, type ComboOption } from "@/components/ui/Combobox";
import { cn, formatIDR } from "@/lib/utils";
import type { TransactionOption } from "./transactionData";
import {
  formatNumberInput,
  onlyDigits,
  parseNumberInput,
  parseQtyDigits,
  type OrderFormItem,
  type OrderTotalsSummary,
} from "./transactionFormUtils";

export function formatOrderPercent(value: number) {
  return `${value.toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;
}

export function OrderCurrencyInput({
  id,
  value,
  onChange,
  placeholder = "0",
  disabled = false,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-10 w-full overflow-hidden rounded-xl border focus-within:border-brand focus-within:ring-2 focus-within:ring-red-100 dark:focus-within:ring-red-900/30",
        disabled && "opacity-60",
      )}
      style={{
        backgroundColor: "var(--card)",
        borderColor: "var(--border)",
        color: "var(--fg)",
      }}
    >
      <span
        className="flex shrink-0 items-center border-r px-2.5 text-xs font-semibold sm:px-3 sm:text-sm"
        style={{ borderColor: "var(--border)", color: "var(--muted)" }}
      >
        Rp
      </span>
      <input
        id={id}
        className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-base tabular-nums outline-none sm:px-3 sm:text-sm"
        inputMode="numeric"
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(formatNumberInput(e.target.value))}
      />
    </div>
  );
}

export function OrderQtyInput({
  id,
  value,
  onChange,
  disabled = false,
}: {
  id?: string;
  value: number;
  onChange: (qty: number) => void;
  disabled?: boolean;
}) {
  const [editingText, setEditingText] = useState<string | null>(null);
  const displayValue = editingText !== null ? editingText : String(value);

  function decrement() {
    if (disabled || value <= 1) return;
    setEditingText(null);
    onChange(value - 1);
  }

  function increment() {
    if (disabled) return;
    setEditingText(null);
    onChange(value + 1);
  }

  return (
    <div
      className={cn(
        "flex h-10 w-full items-center overflow-hidden rounded-xl border focus-within:border-brand focus-within:ring-2 focus-within:ring-red-100 dark:focus-within:ring-red-900/30",
        disabled && "opacity-60",
      )}
      style={{
        backgroundColor: "var(--card)",
        borderColor: "var(--border)",
        color: "var(--fg)",
      }}
    >
      <button
        type="button"
        aria-label="Kurangi jumlah"
        disabled={disabled || value <= 1}
        onClick={decrement}
        className="inline-flex h-full w-9 shrink-0 items-center justify-center transition-colors hover:bg-[var(--hover)] disabled:pointer-events-none disabled:opacity-40"
      >
        <Minus size={14} aria-hidden />
      </button>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label="Jumlah item"
        disabled={disabled}
        value={displayValue}
        onFocus={() => setEditingText(String(value))}
        onChange={(e) => {
          const digits = onlyDigits(e.target.value);
          setEditingText(digits);
          const parsed = parseQtyDigits(digits);
          if (parsed !== null) {
            onChange(parsed);
          }
        }}
        onBlur={() => {
          const parsed = parseQtyDigits(editingText ?? "");
          if (parsed === null) {
            onChange(1);
          }
          setEditingText(null);
        }}
        className="h-full min-w-0 flex-1 bg-transparent text-center text-base font-semibold tabular-nums outline-none sm:text-sm"
      />
      <button
        type="button"
        aria-label="Tambah jumlah"
        disabled={disabled}
        onClick={increment}
        className="inline-flex h-full w-9 shrink-0 items-center justify-center transition-colors hover:bg-[var(--hover)] disabled:pointer-events-none disabled:opacity-40"
      >
        <Plus size={14} aria-hidden />
      </button>
    </div>
  );
}

export function FakeOrderSection({
  idPrefix,
  isFake,
  onToggleFake,
  companyExpense,
  onCompanyExpenseChange,
  totals,
  disabled = false,
}: {
  idPrefix: string;
  isFake: boolean;
  onToggleFake: (next: boolean) => void;
  companyExpense: string;
  onCompanyExpenseChange: (value: string) => void;
  totals: OrderTotalsSummary;
  disabled?: boolean;
}) {
  const expenseInputId = `${idPrefix}-company-expense`;
  const switchId = `${idPrefix}-fake-switch`;
  const showExpenseTooLow =
    Boolean(companyExpense.trim()) && totals.isCompanyExpenseTooLow;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <label
          htmlFor={switchId}
          className="cursor-pointer text-sm font-semibold text-[color:var(--fg)]"
        >
          Tandai sebagai Fake Order
        </label>
        <button
          id={switchId}
          type="button"
          role="switch"
          aria-checked={isFake}
          disabled={disabled}
          onClick={() => onToggleFake(!isFake)}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)] disabled:cursor-not-allowed disabled:opacity-50",
            isFake ? "bg-brand" : "bg-slate-300 dark:bg-slate-600",
          )}
        >
          <span
            className={cn(
              "inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform",
              isFake ? "translate-x-5" : "translate-x-0.5",
            )}
          />
        </button>
      </div>

      {isFake && (
        <div className="space-y-2.5 rounded-xl bg-red-50/90 p-3.5 dark:bg-red-950/35">
          <div>
            <label
              htmlFor={expenseInputId}
              className="mb-1.5 block text-xs font-semibold text-red-900 dark:text-red-200"
            >
              Pengeluaran Dana Perusahaan
            </label>
            <OrderCurrencyInput
              id={expenseInputId}
              value={companyExpense}
              onChange={onCompanyExpenseChange}
              disabled={disabled}
            />
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-red-200/70 pt-2 text-sm tabular-nums dark:border-red-900/50">
            <span className="font-medium text-red-900 dark:text-red-200">
              Total Biaya Hangus
            </span>
            <span className="text-base font-bold text-red-600 dark:text-red-400">
              {formatIDR(totals.burnCost)}
            </span>
          </div>
          {showExpenseTooLow && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">
              Pengeluaran perusahaan tidak boleh lebih kecil dari pendapatan bersih.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function PreorderOrderSwitch({
  id,
  checked,
  onToggle,
  disabled = false,
}: {
  id: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-3">
        <label
          htmlFor={id}
          className="cursor-pointer text-sm font-semibold text-[color:var(--fg)]"
        >
          Pre-Order / Corporate
        </label>
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={checked}
          disabled={disabled}
          onClick={() => onToggle(!checked)}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)] disabled:cursor-not-allowed disabled:opacity-50",
            checked ? "bg-sky-600" : "bg-slate-300 dark:bg-slate-600",
          )}
        >
          <span
            className={cn(
              "inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform",
              checked ? "translate-x-5" : "translate-x-0.5",
            )}
          />
        </button>
      </div>
      <p className="text-[11px]" style={{ color: "var(--muted)" }}>
        Order borongan — tidak mengubah baseline forecast harian.
      </p>
    </div>
  );
}

export function OrderReceiptSummary({
  totals,
}: {
  totals: OrderTotalsSummary;
}) {
  return (
    <div className="space-y-2 rounded-xl bg-slate-50/90 p-3.5 text-sm tabular-nums dark:bg-slate-800/45">
      <div className="flex items-baseline justify-between gap-2">
        <span style={{ color: "var(--muted)" }}>
          Total Omset{" "}
          <span className="text-xs">({totals.totalQty} item)</span>
        </span>
        <span className="font-semibold text-[color:var(--fg)]">
          {formatIDR(totals.gross)}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span style={{ color: "var(--muted)" }}>
          Potongan / Komisi{" "}
          <span className="text-xs">
            ({formatOrderPercent(totals.feePercent)})
          </span>
        </span>
        <span
          className={cn(
            "font-semibold",
            totals.isNetTooHigh
              ? "text-red-600 dark:text-red-400"
              : "text-[color:var(--fg)]",
          )}
        >
          {formatIDR(totals.fee)}
        </span>
      </div>
      <div
        className="flex items-baseline justify-between gap-2 border-t pt-2"
        style={{ borderColor: "var(--border)" }}
      >
        <span className="font-semibold text-[color:var(--fg)]">
          Pendapatan Bersih
        </span>
        <span className="text-base font-bold text-emerald-700 dark:text-emerald-400">
          {formatIDR(totals.net)}
        </span>
      </div>
      {totals.isNetTooHigh && (
        <p className="text-xs font-medium text-red-600 dark:text-red-400">
          Pendapatan bersih tidak boleh lebih besar dari total omset.
        </p>
      )}
    </div>
  );
}

export function OrderFormBody({
  mode,
  idPrefix,
  role,
  myOutletId,
  outlets,
  merchants,
  variantOptions,
  outletId,
  onOutletChange,
  orderNumber,
  onOrderNumberChange,
  orderNumberInputRef,
  merchantId,
  onMerchantChange,
  date,
  onDateChange,
  items,
  onAddItem,
  onRemoveItem,
  onVariantChange,
  onQtyChange,
  onPriceChange,
  netIncome,
  onNetIncomeChange,
  isFake,
  onToggleFake,
  isPreorder = false,
  onTogglePreorder,
  companyExpense,
  onCompanyExpenseChange,
  totals,
  pending,
  pendingMode,
  topBanner,
  onSubmit,
  onSaveAndContinue,
  onCancel,
}: {
  mode: "create" | "edit";
  idPrefix: string;
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: TransactionOption[];
  merchants: TransactionOption[];
  variantOptions: ComboOption[];
  outletId: string;
  onOutletChange: (value: string) => void;
  orderNumber: string;
  onOrderNumberChange: (value: string) => void;
  orderNumberInputRef?: RefObject<HTMLInputElement | null>;
  merchantId: string;
  onMerchantChange: (value: string) => void;
  date: string;
  onDateChange: (value: string) => void;
  items: OrderFormItem[];
  onAddItem: () => void;
  onRemoveItem: (index: number) => void;
  onVariantChange: (index: number, variantId: string) => void;
  onQtyChange: (index: number, qty: number) => void;
  onPriceChange: (index: number, value: string) => void;
  netIncome: string;
  onNetIncomeChange: (value: string) => void;
  isFake: boolean;
  onToggleFake: (next: boolean) => void;
  isPreorder?: boolean;
  onTogglePreorder?: (next: boolean) => void;
  companyExpense: string;
  onCompanyExpenseChange: (value: string) => void;
  totals: OrderTotalsSummary;
  pending: boolean;
  pendingMode?: "close" | "continue" | null;
  topBanner?: ReactNode;
  onSubmit: (e: React.FormEvent) => void;
  onSaveAndContinue?: () => void;
  onCancel?: () => void;
}) {
  const outletName =
    outlets.find((o) => o.id === myOutletId)?.name ?? "(belum diassign)";
  const savingClose = pending && (mode === "edit" || pendingMode === "close");
  const savingContinue = pending && mode === "create" && pendingMode === "continue";
  const showMobileExpenseTooLow =
    isFake && Boolean(companyExpense.trim()) && totals.isCompanyExpenseTooLow;

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      className="flex h-full min-h-0 min-w-0 flex-col"
    >
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row lg:gap-5">
        {/* Kolom kiri: 1 scroll area mulus di mobile & desktop */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pb-3 lg:pr-1">
          {topBanner}

          {role === "kasir" && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs dark:bg-slate-800/45">
              <span
                className="inline-flex items-center gap-1.5 font-medium"
                style={{ color: "var(--muted)" }}
              >
                <Store size={14} aria-hidden />
                Outlet
              </span>
              <span className="truncate font-semibold text-[color:var(--fg)]">
                {outletName}
              </span>
            </div>
          )}

          {/* Informasi Transaksi (tanpa kotak border luar) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {role === "super_admin" && (
              <div className="min-w-0">
                <label
                  htmlFor={`${idPrefix}-outlet`}
                  className="label mb-1 block"
                >
                  Outlet
                </label>
                <select
                  id={`${idPrefix}-outlet`}
                  className="input"
                  value={outletId}
                  disabled={pending}
                  onChange={(e) => onOutletChange(e.target.value)}
                >
                  <option value="">-- pilih outlet --</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="min-w-0">
              <label
                htmlFor={`${idPrefix}-merchant`}
                className="label mb-1 block"
              >
                Food Merchant
              </label>
              <select
                id={`${idPrefix}-merchant`}
                className="input"
                value={merchantId}
                disabled={pending}
                onChange={(e) => onMerchantChange(e.target.value)}
              >
                <option value="">-- pilih merchant --</option>
                {merchants.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label
                htmlFor={`${idPrefix}-order-number`}
                className="label mb-1 block"
              >
                Nomor Pesanan
              </label>
              <input
                ref={orderNumberInputRef}
                id={`${idPrefix}-order-number`}
                className="input"
                value={orderNumber}
                disabled={pending}
                onChange={(e) => onOrderNumberChange(e.target.value)}
                placeholder="Opsional"
                maxLength={80}
              />
            </div>

            <div
              className={cn(
                "min-w-0",
                role === "kasir" && "sm:col-span-2",
              )}
            >
              <label htmlFor={`${idPrefix}-date`} className="label mb-1 block">
                Tanggal &amp; Waktu
              </label>
              <input
                id={`${idPrefix}-date`}
                className="input"
                type="datetime-local"
                disabled={pending}
                value={date}
                onChange={(e) => onDateChange(e.target.value)}
              />
            </div>
          </div>

          {/* Item Transaksi (border-t tipis, tiap baris tint lembut tanpa border) */}
          <div
            className="space-y-3 border-t pt-4"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="label">Item Transaksi</div>
                <div
                  className="text-xs tabular-nums"
                  style={{ color: "var(--muted)" }}
                >
                  {items.length} varian · {totals.totalQty} qty
                </div>
              </div>
              <button
                type="button"
                className="btn-outline h-9 shrink-0 px-3 text-xs sm:text-sm"
                disabled={pending}
                onClick={onAddItem}
              >
                <Plus size={14} aria-hidden />
                Tambah Varian
              </button>
            </div>

            <div className="space-y-2.5">
              {items.map((it, i) => {
                const lineSubtotal =
                  it.qty * parseNumberInput(it.initial_price);
                return (
                  <div
                    key={it.key}
                    className="space-y-2.5 rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45"
                  >
                    <div className="flex items-end gap-2">
                      <div className="min-w-0 flex-1">
                        <label
                          htmlFor={`${idPrefix}-variant-${it.key}`}
                          className="mb-1 block text-xs font-medium"
                          style={{ color: "var(--muted)" }}
                        >
                          Varian
                        </label>
                        <Combobox
                          id={`${idPrefix}-variant-${it.key}`}
                          options={variantOptions}
                          value={it.product_variant_id}
                          disabled={pending}
                          onChange={(v) => onVariantChange(i, v)}
                          placeholder="-- pilih varian --"
                        />
                      </div>
                      <button
                        type="button"
                        aria-label={`Hapus item baris ${i + 1}`}
                        title="Hapus baris"
                        disabled={pending || items.length === 1}
                        onClick={() => onRemoveItem(i)}
                        className="btn-ghost h-10 w-10 shrink-0 p-0 text-red-600 dark:text-red-400 sm:h-9 sm:w-9"
                      >
                        <Trash2 size={15} aria-hidden />
                      </button>
                    </div>

                    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-end">
                      <div className="min-w-0">
                        <label
                          htmlFor={`${idPrefix}-qty-${it.key}`}
                          className="mb-1 block text-xs font-medium"
                          style={{ color: "var(--muted)" }}
                        >
                          Qty
                        </label>
                        <OrderQtyInput
                          id={`${idPrefix}-qty-${it.key}`}
                          value={it.qty}
                          disabled={pending}
                          onChange={(qty) => onQtyChange(i, qty)}
                        />
                      </div>

                      <div className="min-w-0">
                        <label
                          htmlFor={`${idPrefix}-price-${it.key}`}
                          className="mb-1 block text-xs font-medium"
                          style={{ color: "var(--muted)" }}
                        >
                          Harga Satuan
                        </label>
                        <OrderCurrencyInput
                          id={`${idPrefix}-price-${it.key}`}
                          value={it.initial_price}
                          disabled={pending}
                          onChange={(val) => onPriceChange(i, val)}
                        />
                      </div>

                      <div className="col-span-2 flex items-center justify-between text-xs tabular-nums sm:col-span-1 sm:block sm:min-w-[6.75rem] sm:pb-2 sm:text-right">
                        <div
                          className="font-medium"
                          style={{ color: "var(--muted)" }}
                        >
                          Subtotal
                        </div>
                        <div className="text-sm font-semibold text-[color:var(--fg)]">
                          {formatIDR(lineSubtotal)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Fake Order & Pre-Order di Mobile */}
          <div
            className="space-y-3 border-t pt-3.5 lg:hidden"
            style={{ borderColor: "var(--border)" }}
          >
            <FakeOrderSection
              idPrefix={`${idPrefix}-mobile`}
              isFake={isFake}
              onToggleFake={onToggleFake}
              companyExpense={companyExpense}
              onCompanyExpenseChange={onCompanyExpenseChange}
              totals={totals}
              disabled={pending}
            />
            {!isFake && onTogglePreorder && (
              <PreorderOrderSwitch
                id={`${idPrefix}-mobile-preorder-switch`}
                checked={isPreorder}
                onToggle={onTogglePreorder}
                disabled={pending}
              />
            )}
          </div>
        </div>

        {/* Kolom kanan sticky Desktop */}
        <aside
          className="hidden min-h-0 flex-col gap-3.5 overflow-y-auto lg:flex lg:w-80 lg:shrink-0 lg:border-l lg:pl-5"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="space-y-2 rounded-xl bg-emerald-50/90 p-3.5 dark:bg-emerald-950/35">
            <label
              htmlFor={`${idPrefix}-net-income`}
              className="block text-sm font-semibold text-emerald-900 dark:text-emerald-200"
            >
              Pendapatan Bersih
            </label>
            <OrderCurrencyInput
              id={`${idPrefix}-net-income`}
              value={netIncome}
              disabled={pending}
              onChange={onNetIncomeChange}
            />
            {!isFake && (
              <p className="text-xs text-emerald-800/90 dark:text-emerald-300/90">
                Potongan dihitung otomatis dari omset dikurangi bersih.
              </p>
            )}
          </div>

          {!isFake && <OrderReceiptSummary totals={totals} />}

          <FakeOrderSection
            idPrefix={`${idPrefix}-desktop`}
            isFake={isFake}
            onToggleFake={onToggleFake}
            companyExpense={companyExpense}
            onCompanyExpenseChange={onCompanyExpenseChange}
            totals={totals}
            disabled={pending}
          />

          {!isFake && onTogglePreorder && (
            <PreorderOrderSwitch
              id={`${idPrefix}-desktop-preorder-switch`}
              checked={isPreorder}
              onToggle={onTogglePreorder}
              disabled={pending}
            />
          )}

          <div
            className="mt-auto space-y-2 border-t pt-4"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="submit"
              className="btn-primary h-11 w-full"
              disabled={pending}
            >
              {savingClose && (
                <Loader2
                  size={15}
                  className="motion-safe:animate-spin"
                  aria-hidden
                />
              )}
              {savingClose
                ? "Menyimpan..."
                : mode === "edit"
                  ? "Simpan Perubahan"
                  : "Simpan Transaksi"}
            </button>

            {mode === "create" ? (
              <button
                type="button"
                className="btn-outline h-10 w-full text-sm"
                disabled={pending}
                onClick={onSaveAndContinue}
              >
                {savingContinue && (
                  <Loader2
                    size={14}
                    className="motion-safe:animate-spin"
                    aria-hidden
                  />
                )}
                {savingContinue ? "Menyimpan..." : "Simpan & Input Lagi"}
              </button>
            ) : (
              <button
                type="button"
                className="btn-outline h-10 w-full text-sm"
                disabled={pending}
                onClick={onCancel}
              >
                Batal
              </button>
            )}
          </div>
        </aside>
      </div>

      {/* Footer sticky Mobile ringkas */}
      <div
        className="-mx-4 shrink-0 border-t px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] lg:hidden"
        style={{
          backgroundColor: "var(--card)",
          borderColor: "var(--border)",
        }}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2.5">
          <div className="min-w-0">
            <label
              htmlFor={`${idPrefix}-mobile-net`}
              className="mb-1 block text-xs font-semibold text-emerald-700 dark:text-emerald-300"
            >
              Pendapatan Bersih
            </label>
            <OrderCurrencyInput
              id={`${idPrefix}-mobile-net`}
              value={netIncome}
              disabled={pending}
              onChange={onNetIncomeChange}
            />
          </div>

          {isFake ? (
            <div className="min-w-[7.25rem] rounded-xl bg-red-50/90 px-2.5 py-2 text-right tabular-nums dark:bg-red-950/35">
              <div className="text-[11px] font-medium text-red-900 dark:text-red-200">
                Biaya Hangus
              </div>
              <div className="text-xs font-bold text-red-600 dark:text-red-400">
                {formatIDR(totals.burnCost)}
              </div>
            </div>
          ) : (
            <div className="min-w-[8rem] rounded-xl bg-slate-50/90 px-2.5 py-1.5 text-right tabular-nums dark:bg-slate-800/45">
              <div className="text-[11px] font-semibold text-[color:var(--fg)]">
                Omset {formatIDR(totals.gross)}
              </div>
              <div
                className={cn(
                  "text-[11px]",
                  totals.isNetTooHigh
                    ? "font-semibold text-red-600 dark:text-red-400"
                    : "text-[color:var(--muted)]",
                )}
              >
                Pot. {formatIDR(totals.fee)} ({formatOrderPercent(totals.feePercent)})
              </div>
            </div>
          )}
        </div>

        {totals.isNetTooHigh && (
          <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
            Pendapatan bersih tidak boleh lebih besar dari total omset.
          </p>
        )}
        {showMobileExpenseTooLow && (
          <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
            Pengeluaran perusahaan tidak boleh lebih kecil dari pendapatan bersih.
          </p>
        )}

        <div className="mt-2 grid grid-cols-2 gap-2">
          {mode === "create" ? (
            <button
              type="button"
              className="btn-outline h-11 w-full px-2 text-xs sm:text-sm"
              disabled={pending}
              onClick={onSaveAndContinue}
            >
              {savingContinue && (
                <Loader2
                  size={14}
                  className="motion-safe:animate-spin"
                  aria-hidden
                />
              )}
              {savingContinue ? "Menyimpan..." : "Simpan & Lagi"}
            </button>
          ) : (
            <button
              type="button"
              className="btn-outline h-11 w-full px-2 text-xs sm:text-sm"
              disabled={pending}
              onClick={onCancel}
            >
              Batal
            </button>
          )}
          <button
            type="submit"
            className="btn-primary h-11 w-full px-2 text-xs sm:text-sm"
            disabled={pending}
          >
            {savingClose && (
              <Loader2
                size={14}
                className="motion-safe:animate-spin"
                aria-hidden
              />
            )}
            {savingClose ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </div>
    </form>
  );
}
