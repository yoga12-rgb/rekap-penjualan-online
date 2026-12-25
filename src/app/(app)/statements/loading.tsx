import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function StatementsLoading() {
  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div>
          <h1 className="text-xl font-bold">
            Berita Acara &amp; Surat Pernyataan
          </h1>
        </div>
        <div
          className="inline-flex flex-wrap rounded-md border p-1"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--card)",
          }}
        >
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded bg-brand px-3 py-2 text-xs sm:text-sm font-semibold text-white"
            disabled
          >
            Daftar &amp; Approval
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded px-3 py-2 text-xs sm:text-sm font-semibold"
            style={{ color: "var(--muted)" }}
            disabled
          >
            Buat Surat Baru
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded px-3 py-2 text-xs sm:text-sm font-semibold"
            style={{ color: "var(--muted)" }}
            disabled
          >
            Rekap Laporan
          </button>
        </div>
      </div>
      <MasterTableSkeleton
        title="Memuat berita acara"
        rows={6}
        cols={5}
        showHeader={false}
      />
    </div>
  );
}
