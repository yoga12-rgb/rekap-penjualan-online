import { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import MatrixClient from "./MatrixClient";
import {
  computeMatrixRange,
  normalizeMatrixDateKey,
  type MerchantGroup,
  type MetricType,
  type PeriodType,
} from "./matrixUtils";
import { firstParam } from "@/lib/date";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { Skeleton } from "@/components/ui/Skeleton";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Matriks Omset Harian",
};

type SP = {
  period?: string | string[];
  metric?: string | string[];
  date?: string | string[];
};

export default async function MatrixPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const [profile, params] = await Promise.all([
    requireProfile(),
    searchParams,
  ]);

  if (profile.role !== "super_admin") {
    redirect("/dashboard");
  }

  const rawPeriod = firstParam(params.period);
  const initialPeriod: PeriodType =
    rawPeriod === "monthly" ? "monthly" : "weekly";

  const rawMetric = firstParam(params.metric);
  const initialMetric: MetricType = rawMetric === "net" ? "net" : "gross";

  const initialDateKey = normalizeMatrixDateKey(firstParam(params.date));
  const { from, to } = computeMatrixRange(initialDateKey, initialPeriod);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_revenue_matrix", {
    p_from: from,
    p_to: to,
    p_group_by: "day",
    p_outlet: null,
    p_merchant: null,
  });

  const initialData = Array.isArray(data) ? (data as MerchantGroup[]) : [];
  const initialError = error ? error.message : null;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Matriks Omset Harian
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Laporan matriks pendapatan (crosstab) berdasarkan filter waktu mingguan dan bulanan.
          </p>
        </div>
        <RefreshButton />
      </div>

      <Suspense
        fallback={
          <div className="space-y-4 sm:space-y-6" role="status" aria-label="Memuat matriks omset harian">
            <div
              className="card flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 p-3 sm:p-4"
              aria-hidden="true"
            >
              <Skeleton className="h-10 w-44 rounded-xl" />
              <Skeleton className="h-9 w-56 rounded-xl" />
              <Skeleton className="h-10 w-48 rounded-xl" />
            </div>
            <div className="card p-3 space-y-3 sm:hidden" aria-hidden="true">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-5 w-24 rounded-full" />
                    <Skeleton className="h-4 w-24 rounded-lg" />
                  </div>
                  <Skeleton className="h-4 w-full rounded-lg" />
                </div>
              ))}
            </div>
            <div className="hidden sm:block card p-4 space-y-3" aria-hidden="true">
              <Skeleton className="h-9 w-full rounded-xl" />
              <Skeleton className="h-36 w-full rounded-xl" />
            </div>
          </div>
        }
      >
        <MatrixClient
          key={`${initialPeriod}:${initialMetric}:${initialDateKey}`}
          initialData={initialData}
          initialPeriod={initialPeriod}
          initialMetric={initialMetric}
          initialDateKey={initialDateKey}
          initialFrom={from}
          initialTo={to}
          initialError={initialError}
        />
      </Suspense>
    </div>
  );
}
