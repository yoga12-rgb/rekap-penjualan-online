import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function InventoryProductsLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat produk stok"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Produk Stok
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Kelola SKU stok, masa simpan, stok minimum, dan relasi varian online.
          </p>
        </div>
        <button type="button" className="btn-primary" disabled>
          + Tambah Produk
        </button>
      </div>
      <MasterTableSkeleton
        title="Memuat produk stok"
        cols={6}
        rows={8}
        showHeader={false}
        tableBreakpoint="lg"
      />
    </div>
  );
}
