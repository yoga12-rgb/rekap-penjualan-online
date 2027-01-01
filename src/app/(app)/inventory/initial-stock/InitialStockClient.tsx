"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "@/components/Toast";
import {
  clearDraft,
  isInitialStockDraftMeaningful,
  loadDraft,
  saveDraft,
} from "@/lib/formDraft";
import type {
  CachedInvProductRow,
  CachedLocationRow,
} from "@/lib/mastersCache";
import {
  computeExpiryWibLocal,
  validateInitialStockRows,
  type InvInitialStockRowDraft,
} from "../inventoryData";
import { recordInitialStockBatch } from "./actions";

type RowWithKey = InvInitialStockRowDraft & { key: string };

function makeRow(key: string, locationId: string, todayWib: string): RowWithKey {
  return {
    key,
    location_id: locationId,
    product_id: "",
    quantity: "",
    produced_at: todayWib,
    expires_at: "",
    notes: "",
  };
}

const INITIAL_STOCK_DRAFT_KEY = "inv_initial_stock_draft_v1";
const INITIAL_STOCK_DRAFT_VERSION = 1;

type SavedInitialStockDraft = {
  defaultLoc: string;
  rows: RowWithKey[];
};

export function InitialStockClient({
  locations,
  products,
  todayWib,
}: {
  locations: CachedLocationRow[];
  products: CachedInvProductRow[];
  todayWib: string;
}) {
  const initialDefaultLoc =
    locations.find((l) => l.location_type === "outlet")?.id ??
    locations[0]?.id ??
    "";
  const [defaultLoc, setDefaultLoc] = useState(initialDefaultLoc);
  const [rows, setRows] = useState<RowWithKey[]>(() => [
    makeRow("init-0", initialDefaultLoc, todayWib),
  ]);
  const [lastSavedCount, setLastSavedCount] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const [restorableDraft, setRestorableDraft] = useState<{
    data: SavedInitialStockDraft;
    savedAt: number;
  } | null>(null);
  const [draftChecked, setDraftChecked] = useState(false);

  const hasMeaningfulDraft = useMemo(
    () => isInitialStockDraftMeaningful({ rows }),
    [rows],
  );

  useEffect(() => {
    const t = window.setTimeout(() => {
      const loaded = loadDraft<SavedInitialStockDraft>(
        INITIAL_STOCK_DRAFT_KEY,
        INITIAL_STOCK_DRAFT_VERSION,
      );
      if (loaded?.data && isInitialStockDraftMeaningful(loaded.data)) {
        setRestorableDraft(loaded);
      }
      setDraftChecked(true);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!draftChecked || restorableDraft || !hasMeaningfulDraft) return;
    const t = window.setTimeout(() => {
      saveDraft<SavedInitialStockDraft>(
        INITIAL_STOCK_DRAFT_KEY,
        INITIAL_STOCK_DRAFT_VERSION,
        { defaultLoc, rows },
      );
    }, 500);
    return () => window.clearTimeout(t);
  }, [draftChecked, restorableDraft, hasMeaningfulDraft, defaultLoc, rows]);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );
  const rowErrors = useMemo(
    () => validateInitialStockRows(rows, productById),
    [rows, productById],
  );
  const hasErrors = rowErrors.some(Boolean);
  const totalQty = useMemo(
    () =>
      rows.reduce((sum, r) => {
        const n = Number(r.quantity);
        return sum + (Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0);
      }, 0),
    [rows],
  );

  function addRow() {
    setRows((prev) => [
      ...prev,
      makeRow(`row-${crypto.randomUUID()}`, defaultLoc, todayWib),
    ]);
  }

  function removeRow(key: string) {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  }

  function applyDefaultLocationToAll() {
    if (!defaultLoc) return;
    setRows((prev) => prev.map((r) => ({ ...r, location_id: defaultLoc })));
    toast("Lokasi default diterapkan ke semua baris", "info");
  }

  function updateRow(key: string, patch: Partial<InvInitialStockRowDraft>) {
    setRows((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const next: RowWithKey = { ...row, ...patch };
        if (patch.product_id !== undefined || patch.produced_at !== undefined) {
          const product = productById.get(next.product_id);
          if (product?.is_perishable && product.default_shelf_life_hours && next.produced_at) {
            next.expires_at = computeExpiryWibLocal(
              next.produced_at,
              product.default_shelf_life_hours,
            );
          } else if (!product?.is_perishable) {
            next.expires_at = "";
          }
        }
        return next;
      }),
    );
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (hasErrors) {
      toast("Periksa kembali baris yang masih belum lengkap/valid", "error");
      return;
    }

    start(async () => {
      const res = await recordInitialStockBatch(
        rows.map((r) => {
          const p = productById.get(r.product_id);
          return {
            location_id: r.location_id,
            product_id: r.product_id,
            quantity: Number(r.quantity),
            produced_at: p?.is_perishable ? r.produced_at : todayWib,
            expires_at: p?.is_perishable ? r.expires_at || null : null,
            notes: r.notes || null,
          };
        }),
      );
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      const savedCount = "count" in res ? (res.count ?? rows.length) : rows.length;
      clearDraft(INITIAL_STOCK_DRAFT_KEY);
      setRestorableDraft(null);
      setLastSavedCount(savedCount);
      setRows([makeRow(`row-${crypto.randomUUID()}`, defaultLoc, todayWib)]);
      toast(`${savedCount} batch stok awal berhasil disimpan`, "success");
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Stok Awal (Go-Live)
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Catat saldo stok awal multi-item secara atomik per outlet atau
            Central Kitchen (PRO).
          </p>
        </div>
        <Link href="/inventory" className="btn-outline h-9 text-xs sm:text-sm">
          Lihat Dashboard Stok
        </Link>
      </div>

      {restorableDraft && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <span>Draft stok awal tersimpan ditemukan. Lanjutkan isian terakhir?</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-outline h-7 px-2.5 text-xs bg-[var(--card)]"
              onClick={() => {
                clearDraft(INITIAL_STOCK_DRAFT_KEY);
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
                if (locations.some((l) => l.id === d.defaultLoc)) {
                  setDefaultLoc(d.defaultLoc);
                }
                if (Array.isArray(d.rows) && d.rows.length > 0) {
                  setRows(d.rows);
                }
                setRestorableDraft(null);
                toast("Draft stok awal dipulihkan.", "success");
              }}
            >
              Pulihkan Draft
            </button>
          </div>
        </div>
      )}

      {lastSavedCount !== null && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-emerald-50/90 px-4 py-3 text-sm text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 size={16} aria-hidden="true" />
            {lastSavedCount} batch stok awal berhasil dicatat.
          </span>
          <Link
            href="/inventory"
            className="inline-flex items-center gap-1 font-semibold underline underline-offset-2"
          >
            Lihat di Dashboard Stok
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      )}

      <div className="card p-3.5 sm:p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1 sm:max-w-xs">
            <label htmlFor="init-default-loc" className="label mb-1 block">
              Lokasi Default Baris Baru
            </label>
            <select
              id="init-default-loc"
              className="input h-10 sm:h-9"
              value={defaultLoc}
              onChange={(e) => setDefaultLoc(e.target.value)}
            >
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.location_type === "central_kitchen"
                    ? `${loc.name} (Central Kitchen)`
                    : loc.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn-outline h-10 sm:h-9 text-xs sm:text-sm"
            onClick={applyDefaultLocationToAll}
          >
            Terapkan ke Semua Baris
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <div className="space-y-3">
          {rows.map((row, idx) => {
            const product = productById.get(row.product_id);
            const rowErr = rowErrors[idx];
            return (
              <div key={row.key} className="card space-y-3 p-3.5 sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-xs font-semibold uppercase tracking-wide tabular-nums"
                    style={{ color: "var(--muted)" }}
                  >
                    Baris #{idx + 1}
                  </span>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      className="btn-ghost h-8 w-8 p-0 text-red-600 dark:text-red-400"
                      aria-label={`Hapus baris ${idx + 1}`}
                      onClick={() => removeRow(row.key)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="min-w-0">
                    <label
                      htmlFor={`init-loc-${row.key}`}
                      className="label mb-1 block"
                    >
                      Lokasi
                    </label>
                    <select
                      id={`init-loc-${row.key}`}
                      className="input h-10 sm:h-9"
                      value={row.location_id}
                      onChange={(e) =>
                        updateRow(row.key, { location_id: e.target.value })
                      }
                    >
                      <option value="">-- pilih --</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.code ? `${loc.code} · ${loc.name}` : loc.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0 sm:col-span-2">
                    <label
                      htmlFor={`init-prod-${row.key}`}
                      className="label mb-1 block"
                    >
                      Produk Stok
                    </label>
                    <select
                      id={`init-prod-${row.key}`}
                      className="input h-10 sm:h-9"
                      value={row.product_id}
                      onChange={(e) =>
                        updateRow(row.key, { product_id: e.target.value })
                      }
                    >
                      <option value="">-- pilih produk --</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name} ({p.unit})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0">
                    <label
                      htmlFor={`init-qty-${row.key}`}
                      className="label mb-1 block"
                    >
                      Qty ({product?.unit ?? "unit"})
                    </label>
                    <input
                      id={`init-qty-${row.key}`}
                      type="number"
                      min={1}
                      step={1}
                      className="input h-10 sm:h-9 text-right tabular-nums"
                      placeholder="0"
                      value={row.quantity}
                      onChange={(e) =>
                        updateRow(row.key, { quantity: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="min-w-0">
                    <label
                      htmlFor={`init-produced-${row.key}`}
                      className="label mb-1 block"
                    >
                      Tanggal Produksi (WIB)
                    </label>
                    {product && !product.is_perishable ? (
                      <div
                        className="flex h-10 sm:h-9 items-center rounded-xl bg-slate-50/90 px-3 text-xs dark:bg-slate-800/45"
                        style={{ color: "var(--muted)" }}
                      >
                        Non-perishable (otomatis hari ini)
                      </div>
                    ) : (
                      <input
                        id={`init-produced-${row.key}`}
                        type="date"
                        className="input h-10 sm:h-9"
                        value={row.produced_at}
                        onChange={(e) =>
                          updateRow(row.key, { produced_at: e.target.value })
                        }
                      />
                    )}
                  </div>

                  <div className="min-w-0">
                    <label
                      htmlFor={`init-expires-${row.key}`}
                      className="label mb-1 block"
                    >
                      Kedaluwarsa (WIB)
                    </label>
                    {product && !product.is_perishable ? (
                      <div
                        className="flex h-10 sm:h-9 items-center rounded-xl bg-slate-50/90 px-3 text-xs dark:bg-slate-800/45"
                        style={{ color: "var(--muted)" }}
                      >
                        Tidak ada expired
                      </div>
                    ) : (
                      <input
                        id={`init-expires-${row.key}`}
                        type="datetime-local"
                        className="input h-10 sm:h-9"
                        value={row.expires_at}
                        onChange={(e) =>
                          updateRow(row.key, { expires_at: e.target.value })
                        }
                      />
                    )}
                  </div>

                  <div className="min-w-0">
                    <label
                      htmlFor={`init-notes-${row.key}`}
                      className="label mb-1 block"
                    >
                      Catatan (opsional)
                    </label>
                    <input
                      id={`init-notes-${row.key}`}
                      type="text"
                      maxLength={500}
                      className="input h-10 sm:h-9"
                      placeholder="Saldo pembukaan..."
                      value={row.notes}
                      onChange={(e) =>
                        updateRow(row.key, { notes: e.target.value })
                      }
                    />
                  </div>
                </div>

                {rowErr && (row.product_id || row.quantity) && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {rowErr}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="card flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-outline h-10 sm:h-9"
              disabled={pending}
              onClick={addRow}
            >
              <Plus size={15} aria-hidden="true" />
              Tambah Baris
            </button>
            <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
              <strong className="text-[color:var(--fg)]">{rows.length}</strong> baris · Total{" "}
              <strong className="text-[color:var(--fg)]">
                {totalQty.toLocaleString("id-ID")}
              </strong>{" "}
              unit
            </div>
          </div>

          <button
            type="submit"
            className="btn-primary h-10 sm:h-9 min-w-[10.5rem]"
            disabled={pending || hasErrors}
          >
            {pending ? (
              <>
                <Loader2 size={15} className="motion-safe:animate-spin" />
                Menyimpan...
              </>
            ) : (
              "Simpan Stok Awal"
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
