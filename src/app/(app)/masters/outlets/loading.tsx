import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function OutletsLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat master outlet"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Master Outlet
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Kelola daftar outlet aktif untuk pencatatan transaksi dan laporan operasional.
          </p>
        </div>
        <button type="button" className="btn-primary" disabled>
          + Tambah Outlet
        </button>
      </div>
      <MasterTableSkeleton
        title="Memuat master outlet"
        cols={3}
        rows={6}
        showHeader={false}
      />
    </div>
  );
}
