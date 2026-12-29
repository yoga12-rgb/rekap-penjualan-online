import { BarChart3, ClipboardList } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";

export default function SurveysLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat survey customer"
    >
      <div className="space-y-3">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Survey Customer
        </h1>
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
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold sm:flex-none"
            style={{ color: "var(--muted)" }}
            disabled
          >
            <BarChart3 size={16} aria-hidden="true" />
            Laporan
          </button>
        </div>
      </div>

      <div
        className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]"
        aria-hidden="true"
      >
        <div className="space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="card p-4 space-y-3">
              <Skeleton className="h-5 w-56 max-w-full rounded-lg" />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Array.from({ length: 6 }).map((_, j) => (
                  <Skeleton key={j} className="h-11 w-full rounded-xl" />
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="card p-4 space-y-3 lg:self-start">
          <Skeleton className="h-5 w-36 rounded-lg" />
          <Skeleton className="h-4 w-full rounded-lg" />
          <Skeleton className="h-4 w-3/4 rounded-lg" />
          <Skeleton className="mt-2 h-10 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
