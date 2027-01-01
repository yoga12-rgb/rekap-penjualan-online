import { Skeleton } from "@/components/ui/Skeleton";

export default function TransferDetailLoading() {
  return (
    <div className="space-y-4" role="status" aria-label="Memuat detail transfer">
      <Skeleton className="h-5 w-32 rounded-lg" />
      <Skeleton className="h-44 w-full rounded-2xl" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </div>
  );
}
