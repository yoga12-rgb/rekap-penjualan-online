import type { ReactNode } from "react";
import { ChevronDown, Filter, Plus } from "lucide-react";
import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";

function DisabledField({
  label,
  value = "Memuat...",
}: {
  label: string;
  value?: string;
}) {
  return (
    <div>
      <label className="label">{label}</label>
      <div
        className="input flex items-center"
        aria-hidden="true"
        style={{ color: "var(--muted)" }}
      >
        {value}
      </div>
    </div>
  );
}

function PresetButton({ children }: { children: ReactNode }) {
  return (
    <button
      type="button"
      className="btn-ghost h-8 shrink-0 px-3 text-xs"
      disabled
    >
      {children}
    </button>
  );
}

export default function AdCostsLoading() {
  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h1 className="text-xl font-bold">Biaya Iklan Harian</h1>
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Satu record per tanggal, outlet, dan merchant.
          </p>
        </div>
        <button className="btn-primary" disabled>
          <Plus size={16} /> Tambah Biaya
        </button>
      </div>

      <div className="card p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <span
              className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold sm:hidden opacity-75"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--bg)",
                color: "var(--fg)",
              }}
              aria-hidden="true"
            >
              <Filter size={14} />
              <span>Filter</span>
              <ChevronDown size={14} />
            </span>
            <span className="hidden sm:inline-flex sm:items-center sm:gap-2">
              <Filter size={15} /> Filter
            </span>
          </div>
          <div className="hidden flex-wrap gap-2 sm:flex sm:w-auto">
            <button
              type="button"
              className="btn-ghost h-9 px-3 text-xs sm:text-sm"
              disabled
            >
              Reset
            </button>
            <button
              type="button"
              className="btn-primary h-9 px-3 text-xs font-semibold shadow-sm sm:text-sm"
              disabled
            >
              Terapkan Filter
            </button>
          </div>
        </div>

        <p className="text-xs sm:hidden" style={{ color: "var(--muted)" }}>
          Periode aktif: Memuat...
        </p>

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          <PresetButton>Hari ini</PresetButton>
          <PresetButton>7H</PresetButton>
          <PresetButton>30H</PresetButton>
          <PresetButton>Bulan ini</PresetButton>
          <PresetButton>Bulan lalu</PresetButton>
          <PresetButton>YTD</PresetButton>
        </div>

        <div className="hidden gap-2.5 sm:grid sm:grid-cols-2 lg:grid-cols-4">
          <DisabledField label="Dari" value="Tanggal awal" />
          <DisabledField label="Sampai" value="Tanggal akhir" />
          <DisabledField label="Outlet" value="Semua outlet" />
          <DisabledField label="Merchant" value="Semua merchant" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <SkeletonCard />
        <SkeletonCard />
      </div>

      {/* Mobile Cards */}
      <div className="space-y-2.5 sm:hidden">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <div className="flex shrink-0 gap-1">
                <Skeleton className="h-9 w-9 rounded-md" />
                <Skeleton className="h-9 w-9 rounded-md" />
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              <Skeleton className="h-3.5 w-14" />
              <Skeleton className="h-4 w-28" />
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden sm:block card overflow-hidden">
        <div
          className="grid grid-cols-[1fr_1.2fr_1.2fr_1fr_1.4fr_64px] gap-3 border-b p-3 text-xs font-semibold uppercase"
          style={{ borderColor: "var(--border)" }}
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
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
