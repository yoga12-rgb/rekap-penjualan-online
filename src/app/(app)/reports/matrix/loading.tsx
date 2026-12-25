import { Skeleton } from "@/components/ui/Skeleton";

export default function MatrixLoading() {
  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48 max-w-full sm:w-56" />
        <Skeleton className="h-4 w-80 max-w-full sm:w-96" />
      </div>
      <Skeleton className="h-16 w-full rounded-xl" />

      {/* Mobile Ringkas Skeleton */}
      <div className="card p-3 space-y-3 sm:hidden">
        <Skeleton className="h-12 w-full rounded-lg" />
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="rounded-lg border p-3 space-y-2.5"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        ))}
      </div>

      {/* Desktop Matrix Skeleton */}
      <div className="hidden sm:block card p-6 space-y-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    </div>
  );
}
