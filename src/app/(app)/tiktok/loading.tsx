import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function TikTokLoading() {
  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div>
          <h1 className="text-xl font-bold">Monitoring Konten TikTok</h1>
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
            Recent Update
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded px-3 py-2 text-xs sm:text-sm font-semibold"
            style={{ color: "var(--muted)" }}
            disabled
          >
            Monitoring
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded px-3 py-2 text-xs sm:text-sm font-semibold"
            style={{ color: "var(--muted)" }}
            disabled
          >
            Input &amp; Riwayat
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded px-3 py-2 text-xs sm:text-sm font-semibold"
            style={{ color: "var(--muted)" }}
            disabled
          >
            Akun &amp; Tim
          </button>
        </div>
      </div>
      <MasterTableSkeleton
        title="Memuat konten TikTok"
        rows={6}
        cols={4}
        showHeader={false}
      />
    </div>
  );
}
