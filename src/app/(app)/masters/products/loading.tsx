import { SlidersHorizontal } from "lucide-react";
import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";
import { Skeleton } from "@/components/ui/Skeleton";

export default function ProductsLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat master produk dan varian"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Master Produk &amp; Varian
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Edit HPP, harga default, dan harga merchant langsung di tabel lalu
            klik Simpan Semua.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-outline h-10 sm:h-9 px-3 text-sm inline-flex items-center gap-1.5"
            disabled
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>Ubah Harga Massal</span>
          </button>
          <button
            type="button"
            className="btn-primary h-10 sm:h-9 px-3 text-sm"
            disabled
          >
            + Tambah Produk
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2" aria-hidden="true">
        <Skeleton className="h-10 min-w-[220px] flex-1 rounded-xl" />
        <Skeleton className="h-4 w-40 rounded-lg" />
      </div>

      <MasterTableSkeleton
        title="Memuat master produk dan varian"
        cols={6}
        rows={7}
        showHeader={false}
        tableBreakpoint="lg"
      />
    </div>
  );
}
