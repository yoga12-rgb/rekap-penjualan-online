"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Factory, Minus, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "@/components/Toast";
import {
  clearDraft,
  isProductionDraftMeaningful,
  loadDraft,
  saveDraft,
} from "@/lib/formDraft";
import type {
  CachedInvProductRow,
  CachedLocationRow,
} from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import {
  computeExpiryWibLocal,
  parseWibDateTimeToIso,
} from "../inventoryData";
import { recordProductionBatchAction } from "./actions";
import { getKitchenStepForSku } from "./kitchenOrder";

type ProductionLineDraft = {
  uid: string;
  productId: string;
  quantity: string;
  expiresAt: string;
  expiresTouched: boolean;
};

function buildInitialRows(
  idPrefix: string,
  initialNowWibLocal: string,
  productById: Map<string, CachedInvProductRow>,
  prefillItems?: ReadonlyArray<{ product_id: string; quantity: number }>,
): ProductionLineDraft[] {
  if (prefillItems && prefillItems.length > 0) {
    return prefillItems.map((it, idx) => {
      const p = productById.get(it.product_id);
      const expiresAt =
        p?.is_perishable && p.default_shelf_life_hours
          ? computeExpiryWibLocal(initialNowWibLocal, p.default_shelf_life_hours)
          : "";
      return {
        uid: `${idPrefix}-init-${idx}`,
        productId: it.product_id,
        quantity: String(it.quantity),
        expiresAt,
        expiresTouched: false,
      };
    });
  }
  return [
    {
      uid: `${idPrefix}-0`,
      productId: "",
      quantity: "",
      expiresAt: "",
      expiresTouched: false,
    },
  ];
}

const PRODUCTION_DRAFT_KEY = "inv_production_draft_v1";
const PRODUCTION_DRAFT_VERSION = 1;

type SavedProductionDraft = {
  locationId: string;
  producedAt: string;
  items: ProductionLineDraft[];
};

export function ProductionFormTab({
  centralKitchens,
  products,
  initialNowWibLocal,
  prefillItems,
  onClearPrefill,
  onSuccess,
}: {
  centralKitchens: CachedLocationRow[];
  products: CachedInvProductRow[];
  initialNowWibLocal: string;
  prefillItems?: ReadonlyArray<{ product_id: string; quantity: number }>;
  onClearPrefill: () => void;
  onSuccess: () => void;
}) {
  const idPrefix = useId();
  const counterRef = useRef(100);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  // Urutkan perishable lebih dulu karena tab ini khusus produksi dapur
  const sortedProducts = useMemo(
    () =>
      [...products].sort((a, b) => {
        if (a.is_perishable !== b.is_perishable) {
          return a.is_perishable ? -1 : 1;
        }
        if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
        return a.name.localeCompare(b.name, "id");
      }),
    [products],
  );

  const [locationId, setLocationId] = useState(centralKitchens[0]?.id ?? "");
  const [producedAt, setProducedAt] = useState(initialNowWibLocal);
  const [items, setItems] = useState<ProductionLineDraft[]>(() =>
    buildInitialRows(idPrefix, initialNowWibLocal, productById, prefillItems),
  );
  const [submitting, setSubmitting] = useState(false);
  const [restorableDraft, setRestorableDraft] = useState<{
    data: SavedProductionDraft;
    savedAt: number;
  } | null>(null);
  const [draftChecked, setDraftChecked] = useState(false);
  const hasPrefill = Boolean(prefillItems && prefillItems.length > 0);
  const hasMeaningfulDraft = useMemo(
    () => isProductionDraftMeaningful({ items }),
    [items],
  );

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (!hasPrefill) {
        const loaded = loadDraft<SavedProductionDraft>(
          PRODUCTION_DRAFT_KEY,
          PRODUCTION_DRAFT_VERSION,
        );
        if (loaded?.data && isProductionDraftMeaningful(loaded.data)) {
          setRestorableDraft(loaded);
        }
      }
      setDraftChecked(true);
    }, 0);
    return () => window.clearTimeout(t);
  }, [hasPrefill]);

  useEffect(() => {
    if (!draftChecked || restorableDraft || hasPrefill || !hasMeaningfulDraft) {
      return;
    }
    const t = window.setTimeout(() => {
      saveDraft<SavedProductionDraft>(
        PRODUCTION_DRAFT_KEY,
        PRODUCTION_DRAFT_VERSION,
        { locationId, producedAt, items },
      );
    }, 500);
    return () => window.clearTimeout(t);
  }, [
    draftChecked,
    restorableDraft,
    hasPrefill,
    hasMeaningfulDraft,
    locationId,
    producedAt,
    items,
  ]);

  function nextUid(): string {
    counterRef.current += 1;
    return `${idPrefix}-${counterRef.current}`;
  }

  function handleProducedAtChange(next: string) {
    setProducedAt(next);
    setItems((prev) =>
      prev.map((row) => {
        if (row.expiresTouched || !row.productId) return row;
        const p = productById.get(row.productId);
        if (!p?.is_perishable || !p.default_shelf_life_hours) return row;
        return {
          ...row,
          expiresAt: computeExpiryWibLocal(next, p.default_shelf_life_hours),
        };
      }),
    );
  }

  function handleProductChange(uid: string, nextProductId: string) {
    setItems((prev) =>
      prev.map((row) => {
        if (row.uid !== uid) return row;
        const p = productById.get(nextProductId);
        return {
          ...row,
          productId: nextProductId,
          expiresTouched: false,
          expiresAt:
            p?.is_perishable && p.default_shelf_life_hours
              ? computeExpiryWibLocal(producedAt, p.default_shelf_life_hours)
              : "",
        };
      }),
    );
  }

  function updateQtyByStep(uid: string, deltaSign: 1 | -1) {
    setItems((prev) =>
      prev.map((row) => {
        if (row.uid !== uid) return row;
        const p = productById.get(row.productId);
        const step = getKitchenStepForSku(p?.sku);
        const cur = Number.parseInt(row.quantity || "0", 10);
        const base = Number.isFinite(cur) && cur > 0 ? cur : 0;
        const next = Math.max(0, base + deltaSign * step);
        return { ...row, quantity: next > 0 ? String(next) : "" };
      }),
    );
  }

  function addRow() {
    setItems((prev) => [
      ...prev,
      {
        uid: nextUid(),
        productId: "",
        quantity: "",
        expiresAt: "",
        expiresTouched: false,
      },
    ]);
  }

  function removeRow(uid: string) {
    setItems((prev) => (prev.length > 1 ? prev.filter((r) => r.uid !== uid) : prev));
  }

  function resetForm() {
    clearDraft(PRODUCTION_DRAFT_KEY);
    setRestorableDraft(null);
    onClearPrefill();
    setProducedAt(initialNowWibLocal);
    setItems([
      {
        uid: nextUid(),
        productId: "",
        quantity: "",
        expiresAt: "",
        expiresTouched: false,
      },
    ]);
  }

  const producedIso = parseWibDateTimeToIso(producedAt);
  const rowErrors = items.map((row) => {
    if (!row.productId) return "Pilih produk";
    const p = productById.get(row.productId);
    if (!p) return "Produk tidak valid";
    const qty = Number(row.quantity);
    if (!row.quantity.trim() || !Number.isFinite(qty) || qty <= 0) {
      return "Qty minimal 1";
    }
    if (!Number.isInteger(qty)) return "Qty harus bilangan bulat";
    if (p.is_perishable && !p.default_shelf_life_hours && !row.expiresAt.trim()) {
      return "Waktu kedaluwarsa wajib diisi";
    }
    if (p.is_perishable && row.expiresAt.trim()) {
      const expIso = parseWibDateTimeToIso(row.expiresAt);
      if (!expIso) return "Format kedaluwarsa tidak valid";
      if (producedIso && Date.parse(expIso) <= Date.parse(producedIso)) {
        return "Kedaluwarsa harus setelah waktu produksi";
      }
    }
    return null;
  });

  const duplicateProduct = items.some(
    (row, idx) =>
      row.productId &&
      items.findIndex((other) => other.productId === row.productId) !== idx,
  );

  const totalUnits = items.reduce((sum, r) => {
    const q = Number(r.quantity);
    return Number.isFinite(q) && q > 0 ? sum + Math.floor(q) : sum;
  }, 0);

  const canSubmit =
    !submitting &&
    Boolean(locationId) &&
    Boolean(producedIso) &&
    items.length > 0 &&
    !duplicateProduct &&
    rowErrors.every((e) => e === null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) {
      if (duplicateProduct) {
        toast("Terdapat produk duplikat dalam satu batch.", "error");
      } else {
        const firstErr = rowErrors.find(Boolean);
        toast(firstErr ?? "Periksa kembali isian form produksi.", "error");
      }
      return;
    }

    setSubmitting(true);
    const res = await recordProductionBatchAction({
      location_id: locationId,
      produced_at: producedAt,
      items: items.map((row) => {
        const p = productById.get(row.productId);
        return {
          product_id: row.productId,
          quantity: Number(row.quantity),
          expires_at: p?.is_perishable ? row.expiresAt.trim() || null : null,
        };
      }),
    });
    setSubmitting(false);

    if (res.error) {
      toast(res.error, "error");
      return;
    }
    toast(
      `Produksi ${res.count ?? items.length} batch (${totalUnits.toLocaleString("id-ID")} unit) berhasil dicatat.`,
      "success",
    );
    resetForm();
    onSuccess();
  }

  return (
    <form onSubmit={handleSubmit} className="card space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Catat Produksi Dapur</h2>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Input multi-item batch hasil produksi Central Kitchen (WIB).
          </p>
        </div>
        {prefillItems && prefillItems.length > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
            Diisi dari Rencana Produksi ({prefillItems.length} item)
          </span>
        )}
      </div>

      {restorableDraft && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <span>Draft produksi tersimpan ditemukan. Lanjutkan isian terakhir?</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-outline h-7 px-2.5 text-xs bg-[var(--card)]"
              onClick={() => {
                clearDraft(PRODUCTION_DRAFT_KEY);
                setRestorableDraft(null);
              }}
            >
              Buang
            </button>
            <button
              type="button"
              className="btn-primary h-7 px-2.5 text-xs"
              onClick={() => {
                const d = restorableDraft.data;
                if (centralKitchens.some((c) => c.id === d.locationId)) {
                  setLocationId(d.locationId);
                }
                if (d.producedAt) setProducedAt(d.producedAt);
                if (Array.isArray(d.items) && d.items.length > 0) {
                  setItems(d.items);
                }
                setRestorableDraft(null);
                toast("Draft produksi dipulihkan.", "success");
              }}
            >
              Pulihkan Draft
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="prod-form-location"
            className="mb-1 block text-xs font-semibold"
            style={{ color: "var(--muted)" }}
          >
            Lokasi Central Kitchen
          </label>
          <select
            id="prod-form-location"
            className="input h-10"
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            required
          >
            {centralKitchens.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.code ? `${loc.code} — ${loc.name}` : loc.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="prod-form-produced-at"
            className="mb-1 block text-xs font-semibold"
            style={{ color: "var(--muted)" }}
          >
            Waktu Produksi (WIB)
          </label>
          <input
            id="prod-form-produced-at"
            type="datetime-local"
            className="input h-10"
            value={producedAt}
            onChange={(e) => handleProducedAtChange(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="space-y-2.5 border-t pt-4" style={{ borderColor: "var(--border)" }}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            Daftar Produk ({items.length} baris · {totalUnits.toLocaleString("id-ID")} unit)
          </span>
          <button
            type="button"
            className="btn-outline h-8 px-2.5 text-xs"
            onClick={addRow}
          >
            <Plus size={14} aria-hidden="true" />
            Tambah Baris
          </button>
        </div>

        <div className="space-y-2.5">
          {items.map((row, idx) => {
            const p = productById.get(row.productId);
            const rowErr = rowErrors[idx];
            const isDup =
              Boolean(row.productId) &&
              items.filter((x) => x.productId === row.productId).length > 1;
            const step = getKitchenStepForSku(p?.sku);

            return (
              <div
                key={row.uid}
                className="rounded-xl bg-slate-50/90 p-3 space-y-2.5 dark:bg-slate-800/45"
              >
                <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12 lg:items-end">
                  <div className="lg:col-span-5">
                    <label
                      htmlFor={`prod-item-product-${row.uid}`}
                      className="mb-1 block text-xs font-medium"
                      style={{ color: "var(--muted)" }}
                    >
                      Produk #{idx + 1}
                    </label>
                    <select
                      id={`prod-item-product-${row.uid}`}
                      className="input h-10"
                      value={row.productId}
                      onChange={(e) => handleProductChange(row.uid, e.target.value)}
                      required
                    >
                      <option value="">Pilih produk…</option>
                      {sortedProducts.map((prod) => (
                        <option key={prod.id} value={prod.id}>
                          {prod.sku} — {prod.name}
                          {prod.is_perishable ? "" : " (Non-perishable)"}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-3">
                    <label
                      htmlFor={`prod-item-qty-${row.uid}`}
                      className="mb-1 block text-xs font-medium"
                      style={{ color: "var(--muted)" }}
                    >
                      Qty ({p?.unit ?? "pcs"}) · step ±{step}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Kurangi ${step} pada baris ${idx + 1}`}
                        className="btn-outline h-10 w-10 shrink-0 p-0"
                        onClick={() => updateQtyByStep(row.uid, -1)}
                      >
                        <Minus size={14} aria-hidden="true" />
                      </button>
                      <input
                        id={`prod-item-qty-${row.uid}`}
                        type="number"
                        min={1}
                        step={1}
                        inputMode="numeric"
                        className="input h-10 text-center tabular-nums"
                        placeholder="0"
                        value={row.quantity}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.uid === row.uid
                                ? { ...x, quantity: e.target.value }
                                : x,
                            ),
                          )
                        }
                        required
                      />
                      <button
                        type="button"
                        aria-label={`Tambah ${step} pada baris ${idx + 1}`}
                        className="btn-outline h-10 w-10 shrink-0 p-0"
                        onClick={() => updateQtyByStep(row.uid, 1)}
                      >
                        <Plus size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="lg:col-span-3">
                    <label
                      htmlFor={`prod-item-exp-${row.uid}`}
                      className="mb-1 block text-xs font-medium"
                      style={{ color: "var(--muted)" }}
                    >
                      Kedaluwarsa (WIB)
                    </label>
                    {p && !p.is_perishable ? (
                      <div
                        className="flex h-10 items-center rounded-xl px-3 text-xs font-medium"
                        style={{ color: "var(--muted)", backgroundColor: "var(--card)" }}
                      >
                        Tanpa kedaluwarsa
                      </div>
                    ) : (
                      <input
                        id={`prod-item-exp-${row.uid}`}
                        type="datetime-local"
                        className="input h-10"
                        value={row.expiresAt}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.uid === row.uid
                                ? {
                                    ...x,
                                    expiresAt: e.target.value,
                                    expiresTouched: true,
                                  }
                                : x,
                            ),
                          )
                        }
                      />
                    )}
                  </div>

                  <div className="flex justify-end lg:col-span-1">
                    <button
                      type="button"
                      aria-label={`Hapus baris ${idx + 1}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-red-600 transition hover:bg-red-50 disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950/40"
                      onClick={() => removeRow(row.uid)}
                      disabled={items.length <= 1}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {(rowErr && (row.productId || row.quantity)) || isDup ? (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {isDup ? "Produk ini sudah dipilih pada baris lain." : rowErr}
                  </p>
                ) : p?.is_perishable && p.default_shelf_life_hours && !row.expiresTouched ? (
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    Otomatis +{p.default_shelf_life_hours} jam dari waktu produksi.
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {duplicateProduct && (
        <p className="text-xs font-semibold text-red-600 dark:text-red-400">
          Gabungkan baris yang memiliki produk sama sebelum menyimpan.
        </p>
      )}

      <div
        className="flex flex-wrap items-center justify-between gap-2 border-t pt-4"
        style={{ borderColor: "var(--border)" }}
      >
        <button
          type="button"
          className="btn-ghost h-9 text-xs sm:text-sm"
          onClick={resetForm}
          disabled={submitting}
        >
          <RotateCcw size={14} aria-hidden="true" />
          Reset Form
        </button>

        <button
          type="submit"
          className={cn("btn-primary h-10 text-sm", submitting && "opacity-75")}
          disabled={!canSubmit}
        >
          <Factory size={16} aria-hidden="true" />
          {submitting
            ? "Menyimpan..."
            : `Simpan Produksi (${totalUnits.toLocaleString("id-ID")} unit)`}
        </button>
      </div>
    </form>
  );
}
