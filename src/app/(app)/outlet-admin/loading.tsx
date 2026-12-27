export default function OutletAdminLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-4 w-80 max-w-full rounded bg-slate-200 dark:bg-slate-800" />
        </div>
        <div className="h-9 w-40 rounded-lg bg-slate-200 dark:bg-slate-800" />
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="card h-20 p-3.5 space-y-2"
            aria-hidden="true"
          >
            <div className="h-4 w-28 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-3 w-40 rounded bg-slate-200 dark:bg-slate-800" />
          </div>
        ))}
      </div>

      <div className="h-10 w-64 rounded-lg bg-slate-200 dark:bg-slate-800" />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="card h-56 p-4 space-y-3"
            aria-hidden="true"
          >
            <div className="flex justify-between">
              <div className="h-6 w-24 rounded-full bg-slate-200 dark:bg-slate-800" />
              <div className="h-5 w-16 rounded-full bg-slate-200 dark:bg-slate-800" />
            </div>
            <div className="h-4 w-48 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="space-y-2 pt-2">
              <div className="h-8 w-full rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-8 w-full rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-8 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
