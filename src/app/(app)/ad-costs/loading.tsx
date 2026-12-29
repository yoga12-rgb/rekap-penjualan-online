import { Megaphone, Plus, Sparkles, Wallet } from "lucide-react";
import { FilterBarSkeleton } from "@/components/ui/FilterBarSkeleton";
import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";
import { STANDARD_DATE_PRESETS } from "@/lib/filterPresets";

const AD_COST_TABS = [
  { label: "Biaya Iklan", icon: Wallet, active: true },
  { label: "Campaign Aktif", icon: Megaphone, active: false },
  { label: "Penawaran Platform", icon: Sparkles, active: false },
];

export default function AdCostsLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat halaman iklan dan campaign"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Iklan &amp; Campaign
            </h1>
            <p className="text-xs sm:text-sm mt-0.5" style={{ color: "var(--muted)" }}>
              Kelola biaya iklan harian, campaign aktif, dan penawaran platform beserta screenshot.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-9 shrink-0 rounded-xl sm:w-28" aria-hidden="true" />
            <button type="button" className="btn-primary" disabled>
              <Plus size={16} aria-hidden="true" /> Tambah Biaya
            </button>
          </div>
        </div>
        <div
          className="inline-flex flex-wrap gap-0.5 rounded-xl border p-1"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--card)",
          }}
          aria-hidden="true"
        >
          {AD_COST_TABS.map(({ label, icon: Icon, active }) => (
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
        fields={["Dari", "Sampai", "Outlet", "Merchant"]}
        gridClassName="sm:grid-cols-2 lg:grid-cols-4"
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <SkeletonCard />
        <SkeletonCard />
      </div>

      {/* Mobile Cards */}
      <div className="space-y-2.5 sm:hidden" aria-hidden="true">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3 w-24 rounded-lg" />
                <Skeleton className="h-4 w-3/4 rounded-lg" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <div className="flex shrink-0 gap-1">
                <Skeleton className="h-9 w-9 rounded-xl" />
                <Skeleton className="h-9 w-9 rounded-xl" />
              </div>
            </div>
            <div
              className="flex items-center justify-between pt-2 border-t"
              style={{ borderColor: "var(--border)" }}
            >
              <Skeleton className="h-3.5 w-14 rounded-lg" />
              <Skeleton className="h-4 w-28 rounded-lg" />
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden sm:block card overflow-hidden" aria-hidden="true">
        <div
          className="grid grid-cols-[1fr_1.2fr_1.2fr_1fr_1.4fr_64px] gap-3 border-b p-3 text-xs font-semibold uppercase"
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          <span>Tanggal</span>
          <span>Outlet</span>
          <span>Merchant</span>
          <span className="text-right">Biaya Iklan</span>
          <span>Catatan</span>
          <span />
        </div>
        <div className="space-y-2 p-3">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}
