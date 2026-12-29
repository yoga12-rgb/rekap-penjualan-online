import { BarChart3, PlusCircle, Settings2 } from "lucide-react";
import { FilterBarSkeleton } from "@/components/ui/FilterBarSkeleton";
import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";
import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";
import { STANDARD_DATE_PRESETS } from "@/lib/filterPresets";

const BUNDLING_TABS = [
  { label: "Laporan", icon: BarChart3, active: true },
  { label: "Input & Riwayat", icon: PlusCircle, active: false },
  { label: "Kelola", icon: Settings2, active: false },
];

export default function BundlingLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat promo bundling"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Promo Bundling
            </h1>
            <p
              className="text-xs sm:text-sm mt-0.5"
              style={{ color: "var(--muted)" }}
            >
              Catat penjualan paket bundling dan pantau performa per kasir &amp;
              outlet.
            </p>
          </div>
          <Skeleton
            className="h-9 w-9 shrink-0 rounded-xl sm:w-28"
            aria-hidden="true"
          />
        </div>
        <div
          className="inline-flex flex-wrap gap-0.5 rounded-xl border p-1"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--card)",
          }}
          aria-hidden="true"
        >
          {BUNDLING_TABS.map(({ label, icon: Icon, active }) => (
            <button
              key={label}
              type="button"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold ${
                active ? "bg-brand text-white" : ""
              }`}
              style={active ? undefined : { color: "var(--muted)" }}
              disabled
            >
              <Icon size={15} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <FilterBarSkeleton
        title="Filter"
        presets={STANDARD_DATE_PRESETS}
        fields={["Dari", "Sampai", "Outlet", "Paket"]}
        gridClassName="sm:grid-cols-2 lg:grid-cols-4"
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>

      <MasterTableSkeleton
        title="Memuat promo bundling"
        rows={5}
        cols={4}
        showHeader={false}
      />
    </div>
  );
}
