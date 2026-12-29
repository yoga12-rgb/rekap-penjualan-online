import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";
import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";

export default function UserPresenceLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat status user online"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            User Online
          </h1>
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Status dihitung dari heartbeat aplikasi. Lokasi adalah perkiraan
            berdasarkan IP/proxy, bukan GPS.
          </p>
        </div>
        <Skeleton className="h-9 w-28 shrink-0 rounded-xl" />
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>

      <MasterTableSkeleton
        title="Memuat status user online"
        rows={6}
        cols={7}
        showHeader={false}
        tableBreakpoint="lg"
      />
    </div>
  );
}
