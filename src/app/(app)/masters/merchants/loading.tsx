import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function MerchantsLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat master food merchant"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Master Food Merchant
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Daftar merchant dinamis &amp; warna badge untuk transaksi, produk,
            dan admin outlet.
          </p>
        </div>
        <button type="button" className="btn-primary" disabled>
          + Tambah Merchant
        </button>
      </div>
      <MasterTableSkeleton
        title="Memuat master food merchant"
        cols={5}
        rows={6}
        showHeader={false}
      />
    </div>
  );
}
