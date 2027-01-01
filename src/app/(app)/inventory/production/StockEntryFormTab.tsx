"use client";

import { useState } from "react";
import { PackagePlus } from "lucide-react";
import { toast } from "@/components/Toast";
import { EmptyState } from "@/components/ui/EmptyState";
import type {
  CachedInvProductRow,
  CachedLocationRow,
} from "@/lib/mastersCache";
import { recordStockEntryAction } from "./actions";

export function StockEntryFormTab({
  locations,
  nonPerishableProducts,
  defaultLocationId,
  initialNowWibLocal,
  onSuccess,
}: {
  locations: CachedLocationRow[];
  nonPerishableProducts: CachedInvProductRow[];
  defaultLocationId: string;
  initialNowWibLocal: string;
  onSuccess: () => void;
}) {
  const [productId, setProductId] = useState("");
  const [locationId, setLocationId] = useState(
    defaultLocationId || locations[0]?.id || "",
  );
  const [quantity, setQuantity] = useState("");
  const [enteredAt, setEnteredAt] = useState(initialNowWibLocal);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (nonPerishableProducts.length === 0) {
    return (
      <EmptyState
        icon={PackagePlus}
        title="Belum ada produk non-perishable aktif"
        description="Tambahkan produk kemasan atau barang tanpa kedaluwarsa di Master Produk Stok terlebih dahulu."
      />
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!productId || !locationId) {
      toast("Pilih produk dan lokasi tujuan terlebih dahulu.", "error");
      return;
    }
    const qtyNum = Number(quantity);
    if (!Number.isInteger(qtyNum) || qtyNum < 1) {
      toast("Kuantitas harus bilangan bulat minimal 1.", "error");
      return;
    }

    setSubmitting(true);
    const res = await recordStockEntryAction({
      product_id: productId,
      location_id: locationId,
      quantity: qtyNum,
      entered_at: enteredAt,
      notes: notes.trim() || null,
    });
    setSubmitting(false);

    if (res.error) {
      toast(res.error, "error");
      return;
    }

    toast("Stok masuk non-perishable berhasil dicatat.", "success");
    setProductId("");
    setQuantity("");
    setEnteredAt(initialNowWibLocal);
    setNotes("");
    onSuccess();
  }

  return (
    <form onSubmit={handleSubmit} className="card space-y-4 p-4 sm:p-5">
      <div>
        <h2 className="text-base font-semibold">
          Stok Masuk (Non-Perishable)
        </h2>
        <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
          Pemasukan stok kemasan/barang tahan lama ke lokasi mana pun. Untuk
          produk perishable dapur, gunakan tab Catat Produksi.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="entry-product-id"
            className="mb-1 block text-xs font-semibold"
            style={{ color: "var(--muted)" }}
          >
            Produk Non-Perishable
          </label>
          <select
            id="entry-product-id"
            className="input h-10"
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            required
          >
            <option value="">Pilih produk…</option>
            {nonPerishableProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.sku} — {p.name} ({p.unit})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="entry-location-id"
            className="mb-1 block text-xs font-semibold"
            style={{ color: "var(--muted)" }}
          >
            Lokasi Tujuan
          </label>
          <select
            id="entry-location-id"
            className="input h-10"
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            required
          >
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.code ? `${loc.code} — ${loc.name}` : loc.name}
                {loc.location_type === "central_kitchen" ? " (Produksi)" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="entry-qty"
            className="mb-1 block text-xs font-semibold"
            style={{ color: "var(--muted)" }}
          >
            Kuantitas
          </label>
          <input
            id="entry-qty"
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            className="input h-10 tabular-nums"
            placeholder="Misal: 100"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
        </div>

        <div>
          <label
            htmlFor="entry-entered-at"
            className="mb-1 block text-xs font-semibold"
            style={{ color: "var(--muted)" }}
          >
            Tanggal &amp; Jam Masuk (WIB)
          </label>
          <input
            id="entry-entered-at"
            type="datetime-local"
            className="input h-10"
            value={enteredAt}
            onChange={(e) => setEnteredAt(e.target.value)}
            required
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="entry-notes"
          className="mb-1 block text-xs font-semibold"
          style={{ color: "var(--muted)" }}
        >
          Catatan (opsional)
        </label>
        <textarea
          id="entry-notes"
          rows={2}
          maxLength={500}
          className="input py-2"
          placeholder="Misal: kirim langsung dari supplier box"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <div
        className="flex justify-end border-t pt-4"
        style={{ borderColor: "var(--border)" }}
      >
        <button
          type="submit"
          className="btn-primary h-10 text-sm"
          disabled={submitting}
        >
          <PackagePlus size={16} aria-hidden="true" />
          {submitting ? "Menyimpan..." : "Catat Stok Masuk"}
        </button>
      </div>
    </form>
  );
}
