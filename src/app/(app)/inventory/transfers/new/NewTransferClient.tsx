"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Minus, Plus, Search, Trash2, X } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay } from "@/lib/date";
import type { CachedInvProductRow, CachedLocationRow } from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import type { InvActiveBatchRow } from "../../inventoryData";
import { createTransferAction } from "../actions";
import {
  buildFefoTransferDraftForProduct,
  isBatchExpired,
  type InvTransferMode,
} from "../transferUtils";

type DraftItem = {
  source_batch_id: string;
  quantity: number;
};

export function NewTransferClient({
  isAdmin,
  myOutletId,
  initialFromId = "",
  initialToId = "",
  initialProductId = "",
  initialQty = 0,
  initialNowMs,
  locations,
  allowedFromLocations,
  products,
  batches,
  loadError,
}: {
  isAdmin: boolean;
  myOutletId: string | null;
  initialFromId?: string;
  initialToId?: string;
  initialProductId?: string;
  initialQty?: number;
  initialNowMs: number;
  locations: CachedLocationRow[];
  allowedFromLocations: CachedLocationRow[];
  products: CachedInvProductRow[];
  batches: InvActiveBatchRow[];
  loadError: string | null;
}) {
  const router = useRouter();
  const defaultFrom =
    allowedFromLocations.find((l) => l.id === initialFromId)?.id ??
    allowedFromLocations.find((l) => l.id === myOutletId)?.id ??
    allowedFromLocations[0]?.id ??
    "";

  const [fromLocationId, setFromLocationId] = useState(defaultFrom);
  const [toLocationId, setToLocationId] = useState(() => {
    const presetTo = locations.find(
      (l) => l.id === initialToId && l.id !== defaultFrom,
    );
    if (presetTo) return presetTo.id;
    const candidate = locations.find((l) => l.id !== defaultFrom);
    return candidate?.id ?? "";
  });
  const [mode, setMode] = useState<InvTransferMode>("two_way");
  const [notes, setNotes] = useState("");
  const [search, setSearch] = useState("");
  const [draftItems, setDraftItems] = useState<DraftItem[]>(() =>
    initialProductId && initialQty > 0
      ? buildFefoTransferDraftForProduct(
          batches,
          defaultFrom,
          initialProductId,
          initialQty,
          initialNowMs,
        )
      : [],
  );
  const [submitting, setSubmitting] = useState(false);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );
  const batchMap = useMemo(
    () => new Map(batches.map((b) => [b.id, b])),
    [batches],
  );

  const destinationOptions = useMemo(
    () => locations.filter((l) => l.id !== fromLocationId),
    [locations, fromLocationId],
  );

  const availableBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return batches.filter((b) => {
      if (b.location_id !== fromLocationId) return false;
      if (!q) return true;
      const p = productMap.get(b.product_id);
      if (!p) return false;
      return (
        p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
      );
    });
  }, [batches, fromLocationId, search, productMap]);

  const draftQtyByBatch = useMemo(
    () => new Map(draftItems.map((it) => [it.source_batch_id, it.quantity])),
    [draftItems],
  );

  function handleFromChange(nextFromId: string) {
    setFromLocationId(nextFromId);
    setDraftItems([]);
    if (toLocationId === nextFromId) {
      const nextDest = locations.find((l) => l.id !== nextFromId);
      setToLocationId(nextDest?.id ?? "");
    }
  }

  function setBatchQty(batchId: string, nextQty: number) {
    const batch = batchMap.get(batchId);
    if (!batch) return;
    if (nextQty > 0 && isBatchExpired(batch.expires_at, initialNowMs)) {
      toast("Batch sudah kedaluwarsa dan tidak dapat ditransfer.", "error");
      return;
    }
    const clamped = Math.max(0, Math.min(batch.remaining_qty, Math.trunc(nextQty)));
    setDraftItems((prev) => {
      if (clamped === 0) return prev.filter((it) => it.source_batch_id !== batchId);
      if (prev.some((it) => it.source_batch_id === batchId)) {
        return prev.map((it) =>
          it.source_batch_id === batchId ? { ...it, quantity: clamped } : it,
        );
      }
      return [...prev, { source_batch_id: batchId, quantity: clamped }];
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!fromLocationId || !toLocationId) {
      toast("Pilih lokasi asal dan tujuan.", "error");
      return;
    }
    if (fromLocationId === toLocationId) {
      toast("Lokasi asal dan tujuan harus berbeda.", "error");
      return;
    }
    if (draftItems.length === 0) {
      toast("Pilih minimal satu batch untuk ditransfer.", "error");
      return;
    }

    setSubmitting(true);
    const res = await createTransferAction({
      from_location_id: fromLocationId,
      to_location_id: toLocationId,
      mode: isAdmin ? mode : "two_way",
      notes: notes.trim() || null,
      items: draftItems,
    });
    setSubmitting(false);

    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Transfer stok berhasil dibuat.", "success");
    if ("transferId" in res && res.transferId) {
      router.push(`/inventory/transfers/${res.transferId}`);
    } else {
      router.push("/inventory/transfers");
    }
  }

  if (allowedFromLocations.length === 0) {
    return (
      <div className="space-y-4">
        <Link
          href="/inventory/transfers"
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
          style={{ color: "var(--muted)" }}
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Kembali ke daftar transfer
        </Link>
        <EmptyState
          icon={Search}
          title="Lokasi asal belum tersedia"
          description="Akun Anda belum terhubung ke lokasi aktif untuk membuat transfer stok."
        />
      </div>
    );
  }

  const totalUnits = draftItems.reduce((s, it) => s + it.quantity, 0);

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1">
        <Link
          href="/inventory/transfers"
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
          style={{ color: "var(--muted)" }}
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Kembali ke daftar transfer
        </Link>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Buat Transfer Stok
        </h1>
        <p className="text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
          Pilih lokasi asal, lokasi tujuan, dan batch stok yang akan dikirim.
        </p>
      </div>

      {loadError && <ErrorState title="Gagal memuat batch" message={loadError} />}

      <div className="card p-4 space-y-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="tr-from" className="label">
              Lokasi Asal
            </label>
            {isAdmin ? (
              <select
                id="tr-from"
                className="input mt-1"
                value={fromLocationId}
                onChange={(e) => handleFromChange(e.target.value)}
              >
                {allowedFromLocations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.code ? `${loc.code} · ${loc.name}` : loc.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="mt-1 flex h-10 items-center rounded-xl bg-slate-50/90 px-3 text-sm font-medium dark:bg-slate-800/45">
                {allowedFromLocations[0]?.code
                  ? `${allowedFromLocations[0].code} · ${allowedFromLocations[0].name}`
                  : allowedFromLocations[0]?.name}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="tr-to" className="label">
              Lokasi Tujuan
            </label>
            <select
              id="tr-to"
              className="input mt-1"
              value={toLocationId}
              onChange={(e) => setToLocationId(e.target.value)}
              required
            >
              {destinationOptions.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.code ? `${loc.code} · ${loc.name}` : loc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tr-mode" className="label">
              Mode Transfer
            </label>
            {isAdmin ? (
              <select
                id="tr-mode"
                className="input mt-1"
                value={mode}
                onChange={(e) => setMode(e.target.value as InvTransferMode)}
              >
                <option value="two_way">Konfirmasi (2-Arah)</option>
                <option value="one_way">Langsung Diterima (1-Arah)</option>
              </select>
            ) : (
              <div className="mt-1 flex h-10 items-center rounded-xl bg-slate-50/90 px-3 text-sm font-medium dark:bg-slate-800/45">
                Konfirmasi (2-Arah)
              </div>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="tr-notes" className="label">
            Catatan Transfer (opsional)
          </label>
          <textarea
            id="tr-notes"
            rows={2}
            maxLength={500}
            className="input mt-1"
            placeholder="Mis. pengantaran sesi pagi oleh kurir..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="card p-4 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold">Pilih Batch dari Lokasi Asal</h2>
            <div className="relative w-full sm:w-64">
              <label htmlFor="tr-batch-search" className="sr-only">
                Cari SKU atau produk
              </label>
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <input
                id="tr-batch-search"
                type="search"
                className={cn("input h-9 pl-8 text-xs", search && "pr-8")}
                placeholder="Cari SKU atau produk..."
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

          {availableBatches.length === 0 ? (
            <div
              className="rounded-xl bg-slate-50/90 p-5 text-center text-xs dark:bg-slate-800/45"
              style={{ color: "var(--muted)" }}
            >
              Tidak ada batch aktif tersedia di lokasi asal yang dipilih.
            </div>
          ) : (
            <div className="space-y-2 max-h-[55dvh] overflow-y-auto pr-0.5">
              {availableBatches.map((batch) => {
                const product = productMap.get(batch.product_id);
                const selectedQty = draftQtyByBatch.get(batch.id) ?? 0;
                const expired = isBatchExpired(batch.expires_at, initialNowMs);
                return (
                  <div
                    key={batch.id}
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50/90 p-3 text-xs dark:bg-slate-800/45",
                      selectedQty > 0 && "ring-2 ring-brand/40",
                      expired && "opacity-70",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">
                        {product?.name ?? "Produk"}
                      </div>
                      <div
                        className="tabular-nums"
                        style={{ color: "var(--muted)" }}
                      >
                        {product?.sku} · Sisa{" "}
                        <strong className="text-[color:var(--fg)]">
                          {batch.remaining_qty} {product?.unit}
                        </strong>{" "}
                        · Prod {isoToWIBDisplay(batch.produced_at)}
                        {batch.expires_at
                          ? ` · Exp ${isoToWIBDisplay(batch.expires_at)}`
                          : ""}
                      </div>
                      {expired && (
                        <div className="mt-0.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                          Expired — tidak dapat ditransfer
                        </div>
                      )}
                    </div>
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Kurangi ${product?.name ?? "batch"}`}
                        className="btn-outline h-9 w-9 p-0"
                        disabled={selectedQty <= 0}
                        onClick={() => setBatchQty(batch.id, selectedQty - 1)}
                      >
                        <Minus size={13} aria-hidden="true" />
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        aria-label={`Jumlah transfer ${product?.name ?? "batch"}`}
                        min={0}
                        max={batch.remaining_qty}
                        disabled={expired && selectedQty === 0}
                        className="input h-9 w-16 px-2 text-center tabular-nums"
                        value={selectedQty === 0 ? "" : selectedQty}
                        placeholder="0"
                        onChange={(e) => {
                          const v = e.target.value.trim();
                          setBatchQty(batch.id, v === "" ? 0 : Number(v));
                        }}
                      />
                      <button
                        type="button"
                        aria-label={`Tambah ${product?.name ?? "batch"}`}
                        className="btn-primary h-9 w-9 p-0"
                        disabled={expired || selectedQty >= batch.remaining_qty}
                        onClick={() => setBatchQty(batch.id, selectedQty + 1)}
                      >
                        <Plus size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <aside className="card p-4 space-y-3 lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold">
              Ringkasan Kiriman ({draftItems.length} batch)
            </h2>
            {draftItems.length > 0 && (
              <button
                type="button"
                className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                onClick={() => setDraftItems([])}
              >
                Bersihkan
              </button>
            )}
          </div>

          {draftItems.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Belum ada batch yang dipilih untuk ditransfer.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {draftItems.map((it) => {
                const b = batchMap.get(it.source_batch_id);
                const p = b ? productMap.get(b.product_id) : null;
                return (
                  <li
                    key={it.source_batch_id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 dark:bg-slate-800/45"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">
                        {p?.name ?? "Produk"}
                      </div>
                      <div
                        className="tabular-nums"
                        style={{ color: "var(--muted)" }}
                      >
                        {it.quantity} {p?.unit}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Hapus ${p?.name ?? "item"}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-[var(--hover)] hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400"
                      onClick={() => setBatchQty(it.source_batch_id, 0)}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <button
            type="submit"
            className="btn-primary w-full"
            disabled={submitting || draftItems.length === 0}
          >
            {submitting
              ? "Menyimpan..."
              : `Buat Transfer (${totalUnits.toLocaleString("id-ID")} unit)`}
          </button>
        </aside>
      </div>
    </form>
  );
}
