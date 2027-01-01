import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function InventoryActivityLoading() {
  return (
    <div className="space-y-4" role="status" aria-label="Memuat log aktivitas stok">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Log Aktivitas Stok
        </h1>
        <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
          Riwayat lengkap seluruh mutasi stok masuk dan keluar lintas lokasi.
        </p>
      </div>
      <MasterTableSkeleton
        title="Memuat log aktivitas"
        cols={6}
        rows={8}
        showHeader={false}
        tableBreakpoint="lg"
      />
    </div>
  );
}
