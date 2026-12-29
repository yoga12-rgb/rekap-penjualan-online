import { FileSpreadsheet, Plus, RefreshCw } from "lucide-react";
import { FilterBarSkeleton } from "@/components/ui/FilterBarSkeleton";
import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";
import { STANDARD_DATE_PRESETS } from "@/lib/filterPresets";

export default function TransactionsLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat transaksi"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Transaksi
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Catat, pantau, dan ekspor seluruh pesanan penjualan online per outlet.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-outline h-9 w-9 shrink-0 p-0 sm:w-auto sm:px-3 text-xs sm:text-sm"
            disabled
            aria-label="Segarkan data"
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span className="hidden sm:inline">Segarkan</span>
          </button>
          <button type="button" className="btn-outline" disabled>
            <FileSpreadsheet size={16} aria-hidden="true" />
            Export Excel
          </button>
          <button type="button" className="btn-primary" disabled>
            <Plus size={16} aria-hidden="true" /> Tambah Transaksi
          </button>
        </div>
      </div>

      <FilterBarSkeleton
        title="Filter"
        presets={STANDARD_DATE_PRESETS}
        fields={[
          "Dari",
          "Sampai",
          "Outlet",
          "Merchant",
          "Varian",
          "Status",
          "Cari",
        ]}
        gridClassName="sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7"
      />

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>

      <div className="space-y-3" aria-hidden="true">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="card relative overflow-hidden p-3 sm:p-4 space-y-3"
          >
            <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-5 w-40 max-w-full rounded-lg" />
                  <Skeleton className="h-4 w-56 max-w-full rounded-lg" />
                </div>
                <div className="flex shrink-0 gap-1">
                  <Skeleton className="h-8 w-8 rounded-lg" />
                  <Skeleton className="h-8 w-8 rounded-lg" />
                  <Skeleton className="h-8 w-8 rounded-lg" />
                </div>
              </div>
              <Skeleton className="h-4 w-64 max-w-full rounded-lg" />
            </div>

            <div className="space-y-2 sm:hidden">
              {Array.from({ length: 2 }).map((_, j) => (
                <div
                  key={j}
                  className="rounded-xl bg-slate-50/90 p-2.5 dark:bg-slate-800/45 space-y-1.5"
                >
                  <Skeleton className="h-4 w-2/3 rounded-lg" />
                  <Skeleton className="h-3.5 w-1/2 rounded-lg" />
                </div>
              ))}
            </div>

            <div
              className="hidden sm:block overflow-hidden rounded-xl border"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="space-y-2 p-3">
                {Array.from({ length: 3 }).map((_, j) => (
                  <Skeleton key={j} className="h-7 w-full rounded-lg" />
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
