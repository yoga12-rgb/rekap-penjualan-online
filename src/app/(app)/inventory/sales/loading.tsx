import { Skeleton } from "@/components/ui/Skeleton";

export default function InventorySalesLoading() {
  return (
    <div className="space-y-4" role="status" aria-label="Memuat penjualan stok">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48 rounded-lg" />
        <Skeleton className="h-4 w-72 max-w-full rounded-lg" />
      </div>
      <Skeleton className="h-10 w-60 rounded-xl" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_360px]">
        <Skeleton className="h-96 w-full rounded-2xl" />
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    </div>
  );
}
