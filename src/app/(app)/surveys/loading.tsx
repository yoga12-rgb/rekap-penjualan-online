import { BarChart3, ClipboardList, RefreshCw } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";

export default function SurveysLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat survey customer"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Survey Customer
            </h1>
            <p
              className="mt-0.5 text-xs sm:text-sm"
              style={{ color: "var(--muted)" }}
            >
              Catat respon pelanggan secara cepat per outlet dan pantau rekap
              hasil survey.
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
          <button
            type="button"
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white sm:flex-none"
            disabled
          >
            <ClipboardList size={16} aria-hidden="true" />
            Input
          </button>
          <button
            type="button"
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300 sm:flex-none"
            disabled
          >
            <BarChart3 size={16} aria-hidden="true" />
            Laporan
          </button>
        </div>
      </div>

      <div
        className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]"
        aria-hidden="true"
      >
        <div className="space-y-3">
          <div className="card p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-16 rounded-lg" />
                <Skeleton className="h-10 w-full rounded-xl" />
              </div>
              <div className="rounded-xl bg-slate-50/90 px-3.5 py-2.5 dark:bg-slate-800/45 space-y-1.5">
                <Skeleton className="h-4 w-24 rounded-lg" />
                <Skeleton className="h-3.5 w-3/4 rounded-lg" />
              </div>
            </div>
          </div>

          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="card p-4 sm:p-5 space-y-4">
              <div className="space-y-2">
                <Skeleton className="h-3 w-24 rounded-lg" />
                <Skeleton className="h-6 w-64 max-w-full rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                {Array.from({ length: 6 }).map((_, j) => (
                  <Skeleton key={j} className="h-12 w-full rounded-xl" />
                ))}
              </div>
              <div
                className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                style={{ borderColor: "var(--border)" }}
              >
                <Skeleton className="h-4 w-44 rounded-lg" />
                <Skeleton className="h-10 w-36 rounded-xl" />
              </div>
            </div>
          ))}
        </div>

        <div className="card p-4 space-y-3 lg:self-start">
          <Skeleton className="h-5 w-28 rounded-lg" />
          <Skeleton className="h-4 w-full rounded-lg" />
          <Skeleton className="h-4 w-5/6 rounded-lg" />
          <Skeleton className="h-4 w-3/4 rounded-lg" />
        </div>
      </div>
    </div>
  );
}
