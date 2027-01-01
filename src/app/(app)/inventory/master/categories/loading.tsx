import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function InventoryCategoriesLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat kategori stok"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Kategori Stok
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Kelola pengelompokan produk inventori dan produksi.
          </p>
        </div>
        <button type="button" className="btn-primary" disabled>
          + Tambah Kategori
        </button>
      </div>
      <MasterTableSkeleton
        title="Memuat kategori stok"
        cols={5}
        rows={6}
        showHeader={false}
      />
    </div>
  );
}
