import { Skeleton } from "@/components/ui/Skeleton";

export default function MatrixLoading() {
  return (
    <div
      className="space-y-4 sm:space-y-6"
      role="status"
      aria-label="Memuat matriks omset harian"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Matriks Omset Harian
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Laporan matriks pendapatan (crosstab) berdasarkan filter waktu
            mingguan dan bulanan.
          </p>
        </div>
        <Skeleton
          className="h-9 w-9 shrink-0 rounded-xl sm:w-28"
          aria-hidden="true"
        />
      </div>

      {/* Toolbar Skeleton */}
      <div
        className="card flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 p-3 sm:p-4"
        aria-hidden="true"
      >
        <Skeleton className="h-10 w-44 rounded-xl" />
        <Skeleton className="h-9 w-56 rounded-xl" />
        <Skeleton className="h-10 w-48 rounded-xl" />
      </div>

      {/* Mobile Ringkas Skeleton */}
      <div className="space-y-3 sm:hidden" aria-hidden="true">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-3.5 w-24 rounded-lg" />
          <Skeleton className="h-8 w-36 rounded-xl" />
        </div>
        <div className="card p-3 space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-24 rounded-full" />
                <Skeleton className="h-4 w-24 rounded-lg" />
              </div>
              <Skeleton className="h-4 w-full rounded-lg" />
              <Skeleton className="h-4 w-4/5 rounded-lg" />
            </div>
          ))}
        </div>
      </div>

      {/* Desktop Matrix Skeleton */}
      <div className="hidden sm:block card p-4 space-y-3" aria-hidden="true">
        <Skeleton className="h-9 w-full rounded-xl" />
        <Skeleton className="h-36 w-full rounded-xl" />
        <Skeleton className="h-36 w-full rounded-xl" />
      </div>
    </div>
  );
}
