import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";

export function CampaignsSkeleton({
  title = "Memuat campaign dan penawaran",
}: {
  title?: string;
}) {
  return (
    <div className="space-y-4" role="status" aria-label={title}>
      {/* 4 KPI cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>

      {/* Filter toolbar */}
      <div className="card p-3 sm:p-3.5" aria-hidden="true">
        <div className="space-y-2.5 rounded-xl bg-slate-50/90 p-2.5 sm:p-3 dark:bg-slate-800/45">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-9 w-full rounded-xl lg:col-span-2" />
            <Skeleton className="h-9 w-full rounded-xl" />
            <Skeleton className="h-9 w-full rounded-xl" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-20 rounded-xl" />
            ))}
          </div>
        </div>
      </div>

      {/* Screenshot card grid */}
      <div
        className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3"
        aria-hidden="true"
      >
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="card overflow-hidden">
            <Skeleton className="aspect-[16/10] w-full rounded-none" />
            <div className="space-y-2.5 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-4 w-16 rounded-lg" />
              </div>
              <Skeleton className="h-5 w-4/5 rounded-lg" />
              <Skeleton className="h-3.5 w-28 rounded-lg" />
              <Skeleton className="h-10 w-full rounded-xl" />
              <div
                className="flex items-center justify-between border-t pt-2.5"
                style={{ borderColor: "var(--border)" }}
              >
                <Skeleton className="h-8 w-28 rounded-xl" />
                <div className="flex items-center gap-1">
                  <Skeleton className="h-9 w-9 rounded-xl sm:h-8 sm:w-8" />
                  <Skeleton className="h-9 w-9 rounded-xl sm:h-8 sm:w-8" />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
