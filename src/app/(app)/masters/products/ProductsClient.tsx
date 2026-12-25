"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { toast } from "@/components/Toast";
import { formatIDR } from "@/lib/utils";
import { formatDateKeyID, isoToWIBDateKey } from "@/lib/date";
import { createProduct, updateProduct, deleteProduct, updateProductPrices } from "./actions";

type Row = { id: string; name: string; hpp: number; base_price: number; created_at: string };
type Merchant = { id: string; name: string; color?: string | null };
type PriceRow = { product_variant_id: string; food_merchant_id: string; price: number };

function priceKey(productId: string, merchantId: string) {
  return `${productId}:${merchantId}`;
}

function onlyDigits(value: string) {
  return value.replace(/\D/g, "");
}

function formatNumberInput(value: string | number) {
  const digits = onlyDigits(String(value));
  return digits ? Number(digits).toLocaleString("id-ID") : "";
}

function parseNumberInput(value: string) {
  const digits = onlyDigits(value);
  return digits ? Number(digits) : 0;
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
      className="flex h-10 w-full overflow-hidden rounded-md border focus-within:border-brand focus-within:ring-2 focus-within:ring-red-100 dark:focus-within:ring-red-900/30"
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

export function ProductsClient({
  rows,
  merchants,
  prices
}: {
  rows: Row[];
  merchants: Merchant[];
  prices: PriceRow[];
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingProductId, setSavingProductId] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const priceMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const price of prices) {
      map.set(priceKey(price.product_variant_id, price.food_merchant_id), Number(price.price));
    }
    return map;
  }, [prices]);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const price of prices) {
      next[priceKey(price.product_variant_id, price.food_merchant_id)] = String(Number(price.price));
    }
    setDrafts(next);
  }, [prices]);

  function openCreate() {
    setEditing(null);
    setOpen(true);
  }

  function openEdit(r: Row) {
    setEditing(r);
    setOpen(true);
  }

  function getDraft(productId: string, merchantId: string) {
    const key = priceKey(productId, merchantId);
    if (key in drafts) return drafts[key];
    const saved = priceMap.get(key);
    return saved == null ? "" : String(saved);
  }

  function setDraft(productId: string, merchantId: string, value: string) {
    const key = priceKey(productId, merchantId);
    setDrafts((current) => ({ ...current, [key]: onlyDigits(value) }));
  }

  function isRowDirty(productId: string) {
    return merchants.some((merchant) => {
      const key = priceKey(productId, merchant.id);
      const saved = priceMap.get(key);
      const savedStr = saved == null ? "" : String(saved);
      const currentStr = key in drafts ? drafts[key] : savedStr;
      return currentStr !== savedStr;
    });
  }

  async function onSubmit(form: HTMLFormElement) {
    const fd = new FormData(form);
    start(async () => {
      const res = editing ? await updateProduct(editing.id, fd) : await createProduct(fd);
      if ((res as any)?.error) toast((res as any).error, "error");
      else {
        toast("Tersimpan", "success");
        setOpen(false);
      }
    });
  }

  async function onSavePrices(row: Row) {
    setSavingProductId(row.id);
    start(async () => {
      const payload = merchants.map((merchant) => {
        const raw = getDraft(row.id, merchant.id).trim();
        return {
          food_merchant_id: merchant.id,
          price: raw ? Number(raw) : null
        };
      });
      const res = await updateProductPrices(row.id, payload);
      setSavingProductId(null);
      if ((res as any)?.error) toast((res as any).error, "error");
      else toast(`Harga ${row.name} tersimpan`, "success");
    });
  }

  function onConfirmDelete() {
    if (!deleting) return;
    start(async () => {
      const res = await deleteProduct(deleting.id);
      setDeleting(null);
      if ((res as any)?.error) toast((res as any).error, "error");
      else toast("Dihapus", "success");
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h1 className="text-xl font-bold">Master Produk & Varian</h1>
        <button className="btn-primary" onClick={openCreate}>+ Tambah Produk</button>
      </div>

      <div className="card p-3 text-xs" style={{ color: "var(--muted)" }}>
        Harga default dipakai sebagai fallback. Isi kolom merchant hanya jika harga produk berbeda di merchant tersebut.
        Mengubah master harga tidak mengubah transaksi lama karena transaksi menyimpan harga snapshot.
      </div>

      {/* Mobile cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
        {rows.map((row) => {
          const dirty = isRowDirty(row.id);
          return (
            <div key={row.id} className="card p-3 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold leading-tight">{row.name}</div>
                  <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                    Dibuat {formatDateKeyID(isoToWIBDateKey(row.created_at))}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    className="btn-ghost h-9 sm:h-8 px-2.5 text-xs"
                    onClick={() => openEdit(row)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn-ghost text-red-600 dark:text-red-400 h-9 sm:h-8 px-2.5 text-xs"
                    onClick={() => setDeleting(row)}
                  >
                    Hapus
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded border p-2" style={{ borderColor: "var(--border)" }}>
                  <div style={{ color: "var(--muted)" }}>HPP (Modal)</div>
                  <div className="font-semibold text-amber-700 dark:text-amber-400">
                    {formatIDR(row.hpp)}
                  </div>
                </div>
                <div className="rounded border p-2" style={{ borderColor: "var(--border)" }}>
                  <div style={{ color: "var(--muted)" }}>Harga Default</div>
                  <div className="font-semibold">{formatIDR(row.base_price)}</div>
                </div>
              </div>
              {merchants.length > 0 && (
                <div className="grid grid-cols-1 gap-2">
                  {merchants.map((merchant) => {
                    const value = getDraft(row.id, merchant.id);
                    const inputId = `mobile-price-${row.id}-${merchant.id}`;
                    return (
                      <div key={merchant.id}>
                        <label htmlFor={inputId} className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                          Harga {merchant.name}
                        </label>
                        <input
                          id={inputId}
                          className="input text-base tabular-nums mt-0.5"
                          inputMode="numeric"
                          value={value}
                          placeholder={`Default ${formatIDR(row.base_price)}`}
                          onChange={(e) => setDraft(row.id, merchant.id, e.target.value)}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  className={dirty ? "btn-primary h-9 px-3 text-xs w-full" : "btn-outline h-9 px-3 text-xs w-full"}
                  onClick={() => onSavePrices(row)}
                  disabled={pending && savingProductId === row.id}
                >
                  {pending && savingProductId === row.id
                    ? "Menyimpan..."
                    : dirty
                      ? "Simpan Perubahan Harga"
                      : "Simpan Harga"}
                </button>
              </div>
            </div>
          );
        })}
        {!rows.length && (
          <div className="card p-3">
            <EmptyState title="Belum ada data" description="Belum ada produk atau varian." />
          </div>
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden lg:block card overflow-auto max-h-[calc(100vh-240px)]">
        <table className="table min-w-[900px]">
          <thead className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 shadow-sm">
            <tr>
              <th className="min-w-44">Produk</th>
              <th className="text-right min-w-36">HPP (Modal)</th>
              <th className="text-right min-w-36">Harga Jual Default</th>
              {merchants.map((merchant) => (
                <th key={merchant.id} className="text-right min-w-40">{merchant.name}</th>
              ))}
              <th className="text-right min-w-44">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const dirty = isRowDirty(row.id);
              return (
                <tr key={row.id} className={dirty ? "bg-amber-50/40 dark:bg-amber-950/15" : undefined}>
                  <td className="py-1.5">
                    <div className="font-medium leading-tight">{row.name}</div>
                    <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                      Dibuat {formatDateKeyID(isoToWIBDateKey(row.created_at))}
                    </div>
                  </td>
                  <td className="text-right font-medium text-amber-700 dark:text-amber-400 py-1.5 align-middle">{formatIDR(row.hpp)}</td>
                  <td className="text-right font-medium py-1.5 align-middle">{formatIDR(row.base_price)}</td>
                  {merchants.map((merchant) => {
                    const value = getDraft(row.id, merchant.id);
                    return (
                      <td key={merchant.id} className="text-right align-top py-1.5">
                        <input
                          aria-label={`Harga ${row.name} di ${merchant.name}`}
                          className="input text-right tabular-nums h-8 py-0.5 px-2 text-base sm:text-sm"
                          inputMode="numeric"
                          value={value}
                          placeholder={String(Number(row.base_price))}
                          onChange={(e) => setDraft(row.id, merchant.id, e.target.value)}
                        />
                        {!value && (
                          <div className="mt-0.5 text-[10px] leading-none" style={{ color: "var(--muted)" }}>
                            fallback {formatIDR(row.base_price)}
                          </div>
                        )}
                      </td>
                    );
                  })}
                  <td className="text-right whitespace-nowrap py-1.5 align-middle">
                    <button
                      type="button"
                      className={`${dirty ? "btn-primary" : "btn-outline"} mr-1 h-9 sm:h-8 px-2.5 py-0.5 text-xs`}
                      onClick={() => onSavePrices(row)}
                      disabled={pending && savingProductId === row.id}
                    >
                      {pending && savingProductId === row.id ? "Menyimpan..." : "Simpan Harga"}
                    </button>
                    <button type="button" className="btn-ghost h-9 sm:h-8 px-2.5 py-0.5 text-xs" onClick={() => openEdit(row)}>Edit</button>
                    <button type="button" className="btn-ghost text-red-600 dark:text-red-400 h-9 sm:h-8 px-2.5 py-0.5 text-xs" onClick={() => setDeleting(row)}>Hapus</button>
                  </td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={4 + merchants.length}>
                  <EmptyState title="Belum ada data" description="Belum ada produk atau varian." />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal open={open} onClose={() => { if (!pending) setOpen(false); }} title={editing ? "Edit Produk" : "Tambah Produk"}>
        <ProductForm
          key={editing?.id ?? "create"}
          editing={editing}
          pending={pending}
          onSubmit={onSubmit}
          onCancel={() => setOpen(false)}
        />
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={onConfirmDelete}
        title="Hapus Produk"
        message={
          <>
            Produk <b>"{deleting?.name}"</b> akan dihapus beserta harga per merchant-nya.
          </>
        }
        busy={pending}
      />
    </div>
  );
}
