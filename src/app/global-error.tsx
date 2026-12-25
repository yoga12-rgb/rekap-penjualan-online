"use client";
import { useEffect } from "react";
import { AlertTriangle, Home, RotateCw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("GlobalError:", error);
  }, [error]);

  return (
    <html lang="id">
      <body className="min-h-screen flex items-center justify-center p-4 bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100 antialiased">
        <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center shadow-lg space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 dark:bg-red-950/40">
            <AlertTriangle
              size={24}
              className="text-red-600 dark:text-red-400"
              aria-hidden="true"
            />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold">Aplikasi mengalami gangguan</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Terjadi kesalahan yang tidak terduga. Muat ulang aplikasi untuk
              melanjutkan aktivitas Anda.
            </p>
            {error.digest && (
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 pt-1">
                Kode referensi: {error.digest}
              </p>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => window.location.assign("/dashboard")}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
            >
              <Home size={15} />
              Kembali ke Dashboard
            </button>
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-red-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
            >
              <RotateCw size={15} />
              Muat Ulang
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
