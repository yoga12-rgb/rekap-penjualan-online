import { Skeleton } from "@/components/ui/Skeleton";

export default function OutletAdminLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat administrasi outlet"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Administrasi Outlet
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Akun merchant terenkripsi, rekening pencairan, alamat, dan zona
            geofence outlet.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2" aria-hidden="true">
          <Skeleton className="h-9 w-36 rounded-xl" />
          <Skeleton className="h-9 w-28 rounded-xl" />
        </div>
      </div>

      <div
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        aria-hidden="true"
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-28 rounded-lg" />
              {i === 0 && <Skeleton className="h-4 w-14 rounded-full" />}
            </div>
            <Skeleton className="h-3 w-40 max-w-full rounded-lg" />
          </div>
        ))}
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
          className="rounded-lg bg-brand px-3 py-1.5 text-xs sm:text-sm font-semibold text-white"
          disabled
        >
          Akun Merchant
        </button>
        <button
          type="button"
          className="rounded-lg px-3 py-1.5 text-xs sm:text-sm font-semibold"
          style={{ color: "var(--muted)" }}
          disabled
        >
          Alamat &amp; Geofence
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-hidden="true">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-6 w-24 rounded-full" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <Skeleton className="h-4 w-48 max-w-full rounded-lg" />
            <div className="space-y-2 rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
              <Skeleton className="h-4 w-full rounded-lg" />
              <Skeleton className="h-4 w-5/6 rounded-lg" />
              <Skeleton className="h-4 w-2/3 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
