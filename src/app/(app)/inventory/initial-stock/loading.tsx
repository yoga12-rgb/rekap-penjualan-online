import { Skeleton } from "@/components/ui/Skeleton";

export default function InitialStockLoading() {
  return (
    <div className="space-y-4" role="status" aria-label="Memuat form stok awal">
      <div className="space-y-2">
        <Skeleton className="h-7 w-44 rounded-lg" />
        <Skeleton className="h-4 w-80 max-w-full rounded-lg" />
      </div>
      <Skeleton className="h-20 w-full rounded-2xl" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </div>
  );
}
