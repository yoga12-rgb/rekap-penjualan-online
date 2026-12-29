import { Skeleton } from "@/components/ui/Skeleton";

export function MasterTableSkeleton({
  title,
  cols = 4,
  rows = 8,
  showHeader = true,
  tableBreakpoint = "sm",
}: {
  title: string;
  cols?: number;
  rows?: number;
  showHeader?: boolean;
  tableBreakpoint?: "sm" | "lg";
}) {
  const mobileCardCount = Math.min(rows, 5);
  const mobileClass =
    tableBreakpoint === "lg"
      ? "grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:hidden"
      : "space-y-2.5 sm:hidden";
  const desktopClass =
    tableBreakpoint === "lg"
      ? "hidden lg:block card overflow-hidden"
      : "hidden sm:block card overflow-hidden";

  return (
    <div className="space-y-4" role="status" aria-label={title}>
      {showHeader && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Skeleton className="h-7 w-44 max-w-[60%] rounded-xl sm:w-56" />
          <Skeleton className="h-9 w-28 rounded-xl sm:w-36" />
        </div>
      )}

      {/* Mobile / Tablet Card Skeleton */}
      <div className={mobileClass}>
        {Array.from({ length: mobileCardCount }).map((_, idx) => (
          <div key={idx} className="card p-3.5 space-y-2.5" aria-hidden="true">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-3/4 rounded-lg" />
                <Skeleton className="h-3 w-1/2 rounded-lg" />
              </div>
              <Skeleton className="h-6 w-16 shrink-0 rounded-full" />
            </div>
            <div
              className="flex items-center justify-between gap-2 pt-2 border-t"
              style={{ borderColor: "var(--border)" }}
            >
              <Skeleton className="h-3.5 w-1/3 rounded-lg" />
              <Skeleton className="h-3.5 w-1/4 rounded-lg" />
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table Skeleton */}
      <div className={desktopClass} aria-hidden="true">
        <div
          className="grid p-3 gap-3 border-b"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))`,
            borderColor: "var(--border)",
          }}
        >
          {Array.from({ length: cols }).map((_, i) => (
            <Skeleton key={i} className="h-3 w-3/4 rounded-lg" />
          ))}
        </div>
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={r}
            className="grid p-3 gap-3 border-b last:border-b-0"
            style={{
              gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))`,
              borderColor: "var(--border)",
            }}
          >
            {Array.from({ length: cols }).map((_, c) => (
              <Skeleton key={c} className="h-4 w-full rounded-lg" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
