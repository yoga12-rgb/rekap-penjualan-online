import { Skeleton } from "@/components/ui/Skeleton";

export default function NewTransferLoading() {
  return (
    <div className="space-y-4" role="status" aria-label="Memuat form transfer baru">
      <Skeleton className="h-5 w-32 rounded-lg" />
      <Skeleton className="h-7 w-52 rounded-lg" />
      <Skeleton className="h-96 w-full rounded-2xl" />
    </div>
  );
}
