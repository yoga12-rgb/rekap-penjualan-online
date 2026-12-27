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
      <div className="flex flex-col gap-1.5">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Matriks Omset Harian
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Laporan matriks pendapatan (crosstab) berdasarkan filter waktu mingguan dan bulanan.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="card p-6 space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-40 w-full" />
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
