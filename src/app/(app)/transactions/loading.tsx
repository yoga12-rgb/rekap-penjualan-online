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

export default function TransactionsLoading() {
  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Transaksi</h1>
        <button className="btn-primary" disabled>
          <Plus size={16} /> Tambah Transaksi
        </button>
      </div>

      <div className="card p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <span
              className="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold sm:hidden opacity-75"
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
          <PresetButton>Minggu lalu</PresetButton>
          <PresetButton>30H</PresetButton>
          <PresetButton>Bulan ini</PresetButton>
          <PresetButton>Bulan lalu</PresetButton>
          <PresetButton>YTD</PresetButton>
        </div>

        <div className="hidden gap-2.5 sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <DisabledField label="Dari" value="Tanggal awal" />
          <DisabledField label="Sampai" value="Tanggal akhir" />
          <DisabledField label="Outlet" value="Semua" />
          <DisabledField label="Merchant" value="Semua" />
          <DisabledField label="Varian" value="Semua" />
          <DisabledField label="Cari" value="No. pesanan / produk" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>

      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card p-3 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-5 w-40 max-w-full" />
                <Skeleton className="h-4 w-56 max-w-full" />
              </div>
              <Skeleton className="h-8 w-20 shrink-0" />
            </div>
            <div className="hidden space-y-2 sm:block">
              {Array.from({ length: 3 }).map((_, j) => (
                <Skeleton key={j} className="h-8 w-full" />
              ))}
            </div>
            <div className="space-y-2 sm:hidden">
              {Array.from({ length: 2 }).map((_, j) => (
                <Skeleton key={j} className="h-16 w-full" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
