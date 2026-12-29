import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("motion-safe:animate-pulse rounded-xl", className)}
      style={{ backgroundColor: "var(--hover)" }}
    />
  );
}

export function SkeletonText({
  lines = 1,
  className
}: { lines?: number; className?: string }) {
  return (
    <div className={cn("space-y-2", className)}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className="h-3 w-full" />
      ))}
    </div>
  );
}

export function SkeletonRows({
  rows = 5,
  cols = 5
}: { rows?: number; cols?: number }) {
  return (
    <div className="overflow-hidden">
      <div className="grid gap-2 p-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
        {Array.from({ length: rows * cols }).map((_, i) => (
          <Skeleton key={i} className="h-4" />
        ))}
      </div>
    </div>
  );
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div className={cn("card p-4", className)} aria-hidden="true">
      <Skeleton className="h-3 w-1/2 max-w-[6rem] mb-3" />
      <Skeleton className="h-7 w-3/4 max-w-[8rem]" />
    </div>
  );
}
