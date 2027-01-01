import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function InventoryMatrixLoading() {
  return (
    <div className="space-y-4" role="status" aria-label="Memuat matriks stok">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Matriks Stok Harian
        </h1>
        <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
          Rekap pergerakan stok awal, masuk, transfer, terjual, disposal, dan akhir.
        </p>
      </div>
      <MasterTableSkeleton
        title="Memuat matriks stok"
        cols={8}
        rows={8}
        showHeader={false}
        tableBreakpoint="lg"
      />
    </div>
  );
}
