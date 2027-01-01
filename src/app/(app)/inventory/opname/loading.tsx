import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function InventoryOpnameLoading() {
  return (
    <div className="space-y-4" role="status" aria-label="Memuat stock opname">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Stock Opname
        </h1>
        <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
          Cocokkan stok fisik dengan stok sistem dan sesuaikan selisih otomatis.
        </p>
      </div>
      <MasterTableSkeleton
        title="Memuat stock opname"
        cols={5}
        rows={8}
        showHeader={false}
      />
    </div>
  );
}
