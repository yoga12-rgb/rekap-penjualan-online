import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function InventoryTransfersLoading() {
  return (
    <div className="space-y-4" role="status" aria-label="Memuat daftar transfer">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Transfer Stok
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Kirim, lacak, dan konfirmasi perpindahan stok antar lokasi.
          </p>
        </div>
      </div>
      <MasterTableSkeleton
        title="Memuat transfer stok"
        cols={6}
        rows={8}
        showHeader={false}
      />
    </div>
  );
}
