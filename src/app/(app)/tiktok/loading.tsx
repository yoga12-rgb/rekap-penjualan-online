import { Activity, PlayCircle, PlusCircle, Settings2 } from "lucide-react";
import { FilterBarSkeleton } from "@/components/ui/FilterBarSkeleton";
import { Skeleton } from "@/components/ui/Skeleton";
import { STANDARD_DATE_PRESETS } from "@/lib/filterPresets";

const TIKTOK_TABS = [
  { label: "Recent Update", icon: PlayCircle, active: true },
  { label: "Monitoring", icon: Activity, active: false },
  { label: "Input & Riwayat", icon: PlusCircle, active: false },
  { label: "Akun & Tim", icon: Settings2, active: false },
];

export default function TikTokLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat monitoring konten TikTok"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Monitoring Konten TikTok
            </h1>
            <p
              className="text-xs sm:text-sm mt-0.5"
              style={{ color: "var(--muted)" }}
            >
              Pantau update video terbaru, keaktifan editor, dan riwayat upload
              harian.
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
          {TIKTOK_TABS.map(({ label, icon: Icon, active }) => (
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
        fields={["Dari", "Sampai", "Outlet", "Akun", "Editor"]}
        gridClassName="sm:grid-cols-2 lg:grid-cols-5"
      />

      <div
        className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"
        aria-hidden="true"
      >
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="card p-3.5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-2/3 rounded-lg" />
                <Skeleton className="h-3 w-1/2 rounded-lg" />
              </div>
              <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
            </div>
            <Skeleton className="h-64 w-full rounded-xl" />
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-3.5 w-24 rounded-lg" />
              <Skeleton className="h-8 w-20 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
