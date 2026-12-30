import { Landmark, ListChecks, Plus, CalendarCheck } from "lucide-react";
import { FilterBarSkeleton } from "@/components/ui/FilterBarSkeleton";
import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";
import { STANDARD_DATE_PRESETS } from "@/lib/filterPresets";

export default function TransfersLoading() {
  return (
    <div className="space-y-4" role="status" aria-label="Memuat bukti transfer">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Bukti Transfer
            </h1>
            <p
              className="mt-0.5 text-xs sm:text-sm"
              style={{ color: "var(--muted)" }}
            >
              Arsip bukti transfer POS &amp; WhatsApp, baca otomatis struk, dan verifikasi mutasi.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton
              className="h-9 w-9 shrink-0 rounded-xl sm:w-28"
              aria-hidden="true"
            />
            <button type="button" className="btn-primary" disabled>
              <Plus size={16} aria-hidden="true" /> Catat Transfer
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
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs sm:text-sm font-semibold text-white"
            disabled
          >
            <ListChecks size={15} aria-hidden="true" /> Daftar Transfer
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold"
            style={{ color: "var(--muted)" }}
            disabled
          >
            <CalendarCheck size={15} aria-hidden="true" /> Rekap Harian
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold"
            style={{ color: "var(--muted)" }}
            disabled
          >
            <Landmark size={15} aria-hidden="true" /> Master Rekening
          </button>
        </div>
      </div>

      <FilterBarSkeleton
        title="Filter"
        presets={STANDARD_DATE_PRESETS}
        fields={["Dari", "Sampai", "Outlet", "Rekening"]}
        gridClassName="sm:grid-cols-2 lg:grid-cols-4"
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>

      <div
        className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3"
        aria-hidden="true"
      >
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="card space-y-3 p-3.5">
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="aspect-[4/3] w-full rounded-xl" />
              <Skeleton className="aspect-[4/3] w-full rounded-xl" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-4 w-20 rounded-lg" />
            </div>
            <Skeleton className="h-6 w-36 rounded-lg" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <div
              className="flex items-center justify-between border-t pt-2.5"
              style={{ borderColor: "var(--border)" }}
            >
              <Skeleton className="h-8 w-24 rounded-xl" />
              <Skeleton className="h-8 w-20 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
