"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BarChart3, PlusCircle, Settings2 } from "lucide-react";
import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { BackToTop } from "@/components/ui/BackToTop";
import {
  clearScopedFilterParams,
  copyPersistentUrlParams,
  queryString,
  setScopedFilterParams,
} from "@/lib/urlParams";
import { cn } from "@/lib/utils";
import { BundlingInputTab } from "./BundlingInputTab";
import { BundlingManageTab } from "./BundlingManageTab";
import { BundlingReportTab } from "./BundlingReportTab";
import {
  getBundlingDefaultRange,
  getBundlingPresetRange,
  type BundlingCashier,
  type BundlingDatePreset,
  type BundlingFilter,
  type BundlingPackage,
  type BundlingReportData,
  type BundlingSale,
  type BundlingTab,
} from "./bundlingData";

type Option = { id: string; name: string };

const TABS: Array<{
  key: BundlingTab;
  label: string;
  icon: typeof BarChart3;
}> = [
  { key: "report", label: "Laporan", icon: BarChart3 },
  { key: "input", label: "Input & Riwayat", icon: PlusCircle },
  { key: "manage", label: "Kelola", icon: Settings2 },
];

export function BundlingClient({
  role,
  myOutletId,
  outlets,
  packages,
  cashiers,
  sales,
  report,
  loadError,
  filter,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  packages: BundlingPackage[];
  cashiers: BundlingCashier[];
  sales: BundlingSale[];
  report: BundlingReportData;
  loadError: string | null;
  filter: BundlingFilter;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [filterPending, startFilterTransition] = useTransition();
  const [visibleTab, setVisibleTab] = useState<BundlingTab>(filter.tab);
  const [draftFilter, setDraftFilter] = useState<BundlingFilter>({
    tab: filter.tab,
    from: filter.from,
    to: filter.to,
    outlet: filter.outlet,
    pkg: filter.pkg,
  });

  useEffect(() => {
    setVisibleTab(filter.tab);
    setDraftFilter({
      tab: filter.tab,
      from: filter.from,
      to: filter.to,
      outlet: filter.outlet,
      pkg: filter.pkg,
    });
  }, [filter.tab, filter.from, filter.to, filter.outlet, filter.pkg]);

  const buildParams = useCallback(
    (nextFilter: BundlingFilter) => {
      const next = new URLSearchParams();
      copyPersistentUrlParams(searchParams, next);
      next.set("tab", nextFilter.tab);
      next.set("from", nextFilter.from);
      next.set("to", nextFilter.to);
      if (nextFilter.outlet) next.set("outlet", nextFilter.outlet);
      if (nextFilter.pkg) next.set("pkg", nextFilter.pkg);
      setScopedFilterParams("bundling", next, {
        tab: nextFilter.tab,
        from: nextFilter.from,
        to: nextFilter.to,
        outlet: nextFilter.outlet,
        pkg: nextFilter.pkg,
      });
      return next;
    },
    [searchParams],
  );

  const navigate = useCallback(
    (nextFilter: BundlingFilter) => {
      const next = buildParams(nextFilter);
      setVisibleTab(nextFilter.tab);
      startFilterTransition(() => router.push(`/bundling${queryString(next)}`));
    },
    [buildParams, router],
  );

  const setTab = useCallback(
    (tab: BundlingTab) => {
      const nextFilter = { ...filter, tab };
      setDraftFilter(nextFilter);
      navigate(nextFilter);
    },
    [filter, navigate],
  );

  const setDraftParam = useCallback(
    (key: "from" | "to" | "outlet" | "pkg", value: string) => {
      setDraftFilter((current) => ({ ...current, [key]: value }));
    },
    [],
  );

  const applyFilter = useCallback(
    (nextFilter = draftFilter) => {
      navigate({ ...nextFilter, tab: visibleTab });
    },
    [draftFilter, navigate, visibleTab],
  );

  const resetFilter = useCallback(() => {
    const def = getBundlingDefaultRange();
    const reset: BundlingFilter = {
      tab: visibleTab,
      from: def.from,
      to: def.to,
      outlet: "",
      pkg: "",
    };
    const next = new URLSearchParams();
    copyPersistentUrlParams(searchParams, next);
    clearScopedFilterParams("bundling", next);
    setScopedFilterParams("bundling", next, {
      tab: reset.tab,
      from: reset.from,
      to: reset.to,
      outlet: reset.outlet,
      pkg: reset.pkg,
    });
    setDraftFilter(reset);
    startFilterTransition(() => router.push(`/bundling${queryString(next)}`));
  }, [router, searchParams, visibleTab]);

  const selectPreset = useCallback(
    (preset: BundlingDatePreset) => {
      const range = getBundlingPresetRange(preset);
      const nextFilter: BundlingFilter = {
        ...filter,
        ...range,
        tab: visibleTab,
      };
      setDraftFilter(nextFilter);
      navigate(nextFilter);
    },
    [filter, navigate, visibleTab],
  );

  const applyFilterPatch = useCallback(
    (patch: Partial<BundlingFilter>) => {
      const nextFilter: BundlingFilter = {
        ...filter,
        ...patch,
        tab: visibleTab,
      };
      setDraftFilter(nextFilter);
      navigate(nextFilter);
    },
    [filter, navigate, visibleTab],
  );

  const isPresetActive = useCallback(
    (preset: BundlingDatePreset) => {
      const range = getBundlingPresetRange(preset);
      return filter.from === range.from && filter.to === range.to;
    },
    [filter.from, filter.to],
  );

  const isSwitchingTab = filterPending && visibleTab !== filter.tab;

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Promo Bundling</h1>
            <p className="text-xs sm:text-sm mt-0.5" style={{ color: "var(--muted)" }}>
              Catat penjualan paket bundling dan pantau performa per kasir &amp; outlet.
            </p>
          </div>
          <RefreshButton />
        </div>

        <div
          className="inline-flex flex-wrap gap-0.5 rounded-xl border p-1"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--card)",
          }}
          role="tablist"
          aria-label="Menu Promo Bundling"
        >
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = visibleTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                  active
                    ? "bg-brand text-white"
                    : "text-slate-700 hover:bg-[var(--hover)] dark:text-slate-300",
                )}
                onClick={() => setTab(item.key)}
              >
                <Icon size={15} />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {isSwitchingTab ? (
        <MasterTableSkeleton
          title="Memuat halaman promo bundling"
          rows={6}
          cols={4}
          showHeader={false}
        />
      ) : visibleTab === "report" ? (
        <BundlingReportTab
          role={role}
          outlets={outlets}
          packages={packages}
          report={report}
          loadError={loadError}
          filter={filter}
          draftFilter={draftFilter}
          filterPending={filterPending}
          onDraftChange={setDraftParam}
          onApplyFilter={() => applyFilter()}
          onApplyPatch={applyFilterPatch}
          onResetFilter={resetFilter}
          onSelectPreset={selectPreset}
          isPresetActive={isPresetActive}
          onReload={() => router.refresh()}
          onGoToInput={() => setTab("input")}
        />
      ) : visibleTab === "input" ? (
        <BundlingInputTab
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          packages={packages}
          cashiers={cashiers}
          sales={sales}
          loadError={loadError}
          filter={filter}
          draftFilter={draftFilter}
          filterPending={filterPending}
          onDraftChange={setDraftParam}
          onApplyFilter={() => applyFilter()}
          onApplyPatch={applyFilterPatch}
          onResetFilter={resetFilter}
          onSelectPreset={selectPreset}
          isPresetActive={isPresetActive}
          onReload={() => router.refresh()}
          onGoToManage={() => setTab("manage")}
        />
      ) : (
        <BundlingManageTab
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          packages={packages}
          cashiers={cashiers}
          loadError={loadError}
          initialOutletFilter={filter.outlet}
          onReload={() => router.refresh()}
        />
      )}
      <BackToTop />
    </div>
  );
}
