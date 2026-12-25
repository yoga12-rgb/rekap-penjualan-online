"use client";
import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCw } from "lucide-react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("AppError:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <div className="card w-full max-w-md p-6 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 dark:bg-red-950/40">
          <AlertTriangle
            size={24}
            className="text-red-600 dark:text-red-400"
            aria-hidden="true"
          />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-bold" style={{ color: "var(--fg)" }}>
            Terjadi kendala saat memuat halaman
          </h1>
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Sistem mengalami gangguan tak terduga. Silakan coba muat ulang
            halaman ini atau kembali ke Dashboard.
          </p>
          {error.digest && (
            <p
              className="text-xs font-mono pt-1"
              style={{ color: "var(--muted)" }}
            >
              Kode referensi: {error.digest}
            </p>
          )}
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
          <Link href="/dashboard" className="btn-outline">
            <Home size={15} />
            Kembali ke Dashboard
          </Link>
          <button type="button" className="btn-primary" onClick={reset}>
            <RotateCw size={15} />
            Coba Lagi
          </button>
        </div>
      </div>
    </div>
  );
}
