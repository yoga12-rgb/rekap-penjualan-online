import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function UserPresenceLoading() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">User Online</h1>
      </div>
      <MasterTableSkeleton
        title="Memuat status user online"
        rows={6}
        cols={5}
        showHeader={false}
        tableBreakpoint="lg"
      />
    </div>
  );
}
