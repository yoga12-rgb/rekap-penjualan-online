import { ClipboardList, MessageSquare, Plus } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";

export default function SurveyMasterLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Memuat master survey"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Master Survey
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Kelola daftar pertanyaan survey dan relasi template jawaban global.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-outline" disabled>
            <Plus size={16} aria-hidden="true" />
            Jawaban
          </button>
          <button type="button" className="btn-primary" disabled>
            <Plus size={16} aria-hidden="true" />
            Pertanyaan
          </button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2" aria-hidden="true">
        {[
          {
            title: "Pertanyaan",
            icon: ClipboardList,
            description:
              "Kasir melihat pertanyaan aktif beserta jawaban yang sudah direlasikan.",
          },
          {
            title: "Template Jawaban Global",
            icon: MessageSquare,
            description:
              "Buat jawaban global, lalu hubungkan ke pertanyaan yang relevan.",
          },
        ].map(({ title, icon: Icon, description }) => (
          <div key={title} className="card p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <div
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                style={{
                  backgroundColor: "var(--hover)",
                  color: "var(--muted)",
                }}
              >
                <Icon size={18} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold">{title}</div>
                <div
                  className="text-xs"
                  style={{ color: "var(--muted)" }}
                >
                  {description}
                </div>
              </div>
            </div>
            <div className="space-y-2 pt-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-3 rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-3/4 rounded-lg" />
                    <Skeleton className="h-3 w-1/3 rounded-lg" />
                  </div>
                  <Skeleton className="h-8 w-20 shrink-0 rounded-xl" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
