import { FileSpreadsheet, RefreshCw } from "lucide-react";
import { FilterBarSkeleton } from "@/components/ui/FilterBarSkeleton";
import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";
import { EXTENDED_DATE_PRESETS } from "@/lib/filterPresets";

const DASHBOARD_TABS = [
  "Tren Harian",
  "Produk Terlaris",
  "Profit Merchant",
  "Outlet",
  "Jam Ramai",
  "Insight",
  "Hari",
  "Detail Transaksi",
];

export default function DashboardLoading() {
  return (
    <div
      className="space-y-3 sm:space-y-4"
      role="status"
      aria-label="Memuat dashboard"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Dashboard
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Ringkasan omset, potongan, biaya iklan, dan performa outlet.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            className="btn-outline h-9 w-9 shrink-0 p-0 sm:w-auto sm:px-3 text-xs sm:text-sm"
            disabled
            aria-label="Segarkan data"
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span className="hidden sm:inline">Segarkan</span>
          </button>
          <button
            type="button"
            className="btn-outline h-9 shrink-0 px-3 text-xs sm:text-sm"
            disabled
          >
            <FileSpreadsheet size={15} aria-hidden="true" />
            Export Tren
          </button>
        </div>
      </div>

      <FilterBarSkeleton
        title="Filter Dashboard"
        presets={EXTENDED_DATE_PRESETS}
        fields={["Dari", "Sampai", "Outlet", "Merchant", "Varian Produk"]}
        gridClassName="sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
        advancedLabel="Pembanding Periode"
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        {Array.from({ length: 11 }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>

      <div
        className="flex overflow-x-auto border-b -mb-1"
        style={{ borderColor: "var(--border)" }}
        aria-hidden="true"
      >
        {DASHBOARD_TABS.map((tab, index) => (
          <button
            key={tab}
            type="button"
            className={`px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium whitespace-nowrap border-b-2 ${
              index === 0 ? "text-red-700 dark:text-red-300" : ""
            }`}
            style={{
              borderColor: index === 0 ? "#b91c1c" : "transparent",
              color: index === 0 ? undefined : "var(--muted)",
            }}
            disabled
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="card p-4" aria-hidden="true">
        <Skeleton className="mb-3 h-4 w-48 max-w-full" />
        <Skeleton className="h-56 sm:h-72 w-full" />
      </div>
    </div>
  );
}
