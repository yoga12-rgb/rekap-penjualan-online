import {
  BarChart3,
  FileSignature,
  PlusCircle,
  RefreshCw,
  Settings2,
} from "lucide-react";
import { FilterBarSkeleton } from "@/components/ui/FilterBarSkeleton";
import { Skeleton } from "@/components/ui/Skeleton";
import { STANDARD_DATE_PRESETS } from "@/lib/filterPresets";

const STATEMENT_TABS = [
  { label: "Daftar & Approval", icon: FileSignature, active: true },
  { label: "Buat Surat Baru", icon: PlusCircle, active: false },
  { label: "Rekap Laporan", icon: BarChart3, active: false },
  { label: "Pengaturan", icon: Settings2, active: false },
];

export default function StatementsLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat berita acara dan surat pernyataan"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Berita Acara &amp; Surat Pernyataan
            </h1>
            <p
              className="text-xs sm:text-sm mt-0.5"
              style={{ color: "var(--muted)" }}
            >
              Catat berita acara produk dengan tanda tangan digital kasir &amp;
              SPV siap cetak A4.
            </p>
          </div>
          <button
            type="button"
            className="btn-outline h-9 w-9 shrink-0 p-0 sm:w-auto sm:px-3 text-xs sm:text-sm"
            disabled
            aria-label="Segarkan data"
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span className="hidden sm:inline">Segarkan</span>
          </button>
        </div>

        <div
          className="inline-flex flex-wrap gap-0.5 rounded-xl border p-1"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--card)",
          }}
          aria-hidden="true"
        >
          {STATEMENT_TABS.map(({ label, icon: Icon, active }) => (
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
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <FilterBarSkeleton
        title="Filter"
        presets={STANDARD_DATE_PRESETS}
        fields={["Dari", "Sampai", "Outlet", "Kategori", "Status"]}
        gridClassName="sm:grid-cols-2 lg:grid-cols-5"
      />

      <div className="space-y-3" aria-hidden="true">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="card p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-5 w-48 max-w-full rounded-lg" />
                <Skeleton className="h-3.5 w-64 max-w-full rounded-lg" />
              </div>
              <Skeleton className="h-6 w-24 shrink-0 rounded-full" />
            </div>
            <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45 space-y-2">
              <Skeleton className="h-4 w-3/4 rounded-lg" />
              <Skeleton className="h-3.5 w-1/2 rounded-lg" />
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Skeleton className="h-8 w-24 rounded-xl" />
              <Skeleton className="h-8 w-28 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
