import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function OutletsLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat master outlet"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Master Outlet
        </h1>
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
