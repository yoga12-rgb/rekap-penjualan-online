import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function InventoryStockLoading() {
  return (
    <div className="space-y-4" role="status" aria-label="Memuat daftar stok">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Daftar Stok &amp; Batch
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Lihat sisa stok per batch, pantau kedaluwarsa, dan catat pengeluaran non-penjualan.
          </p>
        </div>
      </div>
      <MasterTableSkeleton
        title="Memuat daftar stok"
        cols={7}
        rows={8}
        showHeader={false}
      />
    </div>
  );
}
