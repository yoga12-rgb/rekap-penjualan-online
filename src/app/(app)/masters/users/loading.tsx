import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function UsersLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat akun kasir dan admin"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Akun Kasir &amp; Admin
        </h1>
        <button type="button" className="btn-primary" disabled>
          + Tambah Akun
        </button>
      </div>
      <MasterTableSkeleton
        title="Memuat akun kasir dan admin"
        cols={5}
        rows={6}
        showHeader={false}
      />
    </div>
  );
}
