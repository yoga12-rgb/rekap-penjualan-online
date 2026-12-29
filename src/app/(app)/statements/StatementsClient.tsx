"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BarChart3,
  FileSignature,
  PlusCircle,
  Settings2,
} from "lucide-react";
import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";
import { BackToTop } from "@/components/ui/BackToTop";
import { RefreshButton } from "@/components/ui/RefreshButton";
import {
  clearScopedFilterParams,
  copyPersistentUrlParams,
  queryString,
  setScopedFilterParams,
} from "@/lib/urlParams";
import { cn } from "@/lib/utils";
import { StatementFormTab } from "./StatementFormTab";
import { StatementListTab } from "./StatementListTab";
import { StatementManageTab } from "./StatementManageTab";
import { StatementReportTab } from "./StatementReportTab";
import {
  getStatementDefaultRange,
  getStatementPresetRange,
  type ProductStatement,
  type SpvSignatureProfile,
  type StatementCashierSuggestion,
  type StatementCategory,
  type StatementDatePreset,
  type StatementFilter,
  type StatementOutletOption,
  type StatementProductOption,
  type StatementReportData,
  type StatementTab,
} from "./statementData";

type TabDef = {
  key: StatementTab;
  label: string;
  icon: typeof FileSignature;
  adminOnly?: boolean;
};

const TABS: TabDef[] = [
  { key: "list", label: "Daftar & Approval", icon: FileSignature },
  { key: "input", label: "Buat Surat Baru", icon: PlusCircle },
  { key: "report", label: "Rekap Laporan", icon: BarChart3 },
  { key: "manage", label: "Pengaturan", icon: Settings2, adminOnly: true },
];

export function StatementsClient({
  role,
  userFullName,
  myOutletId,
  outlets,
  categories,
  products,
  cashierSuggestions,
  spvProfile,
  statements,
  report,
  pendingCount,
  loadError,
  filter,
}: {
  role: "super_admin" | "kasir";
  userFullName: string;
  myOutletId: string | null;
  outlets: StatementOutletOption[];
  categories: StatementCategory[];
  products: StatementProductOption[];
  cashierSuggestions: StatementCashierSuggestion[];
  spvProfile: SpvSignatureProfile | null;
  statements: ProductStatement[];
  report: StatementReportData;
  pendingCount: number;
  loadError: string | null;
  filter: StatementFilter;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [filterPending, startFilterTransition] = useTransition();
  const [visibleTab, setVisibleTab] = useState<StatementTab>(filter.tab);
  const [draftFilter, setDraftFilter] = useState<StatementFilter>({
    tab: filter.tab,
    from: filter.from,
    to: filter.to,
    outlet: filter.outlet,
    category: filter.category,
    status: filter.status,
  });

  useEffect(() => {
    setVisibleTab(filter.tab);
    setDraftFilter({
      tab: filter.tab,
      from: filter.from,
      to: filter.to,
      outlet: filter.outlet,
      category: filter.category,
      status: filter.status,
    });
  }, [
    filter.tab,
    filter.from,
    filter.to,
    filter.outlet,
    filter.category,
    filter.status,
  ]);

  const buildParams = useCallback(
    (nextFilter: StatementFilter) => {
      const next = new URLSearchParams();
      copyPersistentUrlParams(searchParams, next);
      next.set("tab", nextFilter.tab);
      next.set("from", nextFilter.from);
      next.set("to", nextFilter.to);
      if (nextFilter.outlet) next.set("outlet", nextFilter.outlet);
      if (nextFilter.category) next.set("category", nextFilter.category);
      if (nextFilter.status) next.set("status", nextFilter.status);
      setScopedFilterParams("statements", next, {
        tab: nextFilter.tab,
        from: nextFilter.from,
        to: nextFilter.to,
        outlet: nextFilter.outlet,
        category: nextFilter.category,
        status: nextFilter.status,
      });
      return next;
    },
    [searchParams],
  );

  const navigate = useCallback(
    (nextFilter: StatementFilter) => {
      const next = buildParams(nextFilter);
      setVisibleTab(nextFilter.tab);
      startFilterTransition(() => router.push(`/statements${queryString(next)}`));
    },
    [buildParams, router],
  );

  const setTab = useCallback(
    (tab: StatementTab, overrideStatus?: string) => {
      const nextFilter: StatementFilter = {
        ...filter,
        tab,
        ...(overrideStatus !== undefined ? { status: overrideStatus } : {}),
      };
      setDraftFilter(nextFilter);
      navigate(nextFilter);
    },
    [filter, navigate],
  );

  const setDraftParam = useCallback(
    (key: "from" | "to" | "outlet" | "category" | "status", value: string) => {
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
    const def = getStatementDefaultRange();
    const reset: StatementFilter = {
      tab: visibleTab,
      from: def.from,
      to: def.to,
      outlet: "",
      category: "",
      status: "",
    };
    const next = new URLSearchParams();
    copyPersistentUrlParams(searchParams, next);
    clearScopedFilterParams("statements", next);
    setScopedFilterParams("statements", next, {
      tab: reset.tab,
      from: reset.from,
      to: reset.to,
      outlet: reset.outlet,
      category: reset.category,
      status: reset.status,
    });
    setDraftFilter(reset);
    startFilterTransition(() => router.push(`/statements${queryString(next)}`));
  }, [router, searchParams, visibleTab]);

  const selectPreset = useCallback(
    (preset: StatementDatePreset) => {
      const range = getStatementPresetRange(preset);
      const nextFilter: StatementFilter = {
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
    (patch: Partial<StatementFilter>) => {
      const nextFilter: StatementFilter = {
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
    (preset: StatementDatePreset) => {
      const range = getStatementPresetRange(preset);
      return filter.from === range.from && filter.to === range.to;
    },
    [filter.from, filter.to],
  );

  const isSwitchingTab = filterPending && visibleTab !== filter.tab;
  const visibleTabs = TABS.filter(
    (tab) => !tab.adminOnly || role === "super_admin",
  );

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Berita Acara &amp; Surat Pernyataan
            </h1>
            <p className="text-xs sm:text-sm mt-0.5" style={{ color: "var(--muted)" }}>
              Catat berita acara produk dengan tanda tangan digital kasir &amp; SPV siap cetak A4.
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
          aria-label="Menu Berita Acara Produk"
        >
          {visibleTabs.map((item) => {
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
                <span>{item.label}</span>
                {item.key === "list" && pendingCount > 0 && (
                  <span
                    className={cn(
                      "ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold leading-[18px] tabular-nums",
                      active
                        ? "bg-white/95 text-red-700"
                        : "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200",
                    )}
                  >
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {isSwitchingTab ? (
        <MasterTableSkeleton
          title="Memuat halaman berita acara"
          rows={6}
          cols={5}
          showHeader={false}
        />
      ) : visibleTab === "list" ? (
        <StatementListTab
          role={role}
          userFullName={userFullName}
          outlets={outlets}
          categories={categories}
          products={products}
          cashierSuggestions={cashierSuggestions}
          spvProfile={spvProfile}
          statements={statements}
          pendingCount={pendingCount}
          loadError={loadError}
          filter={filter}
          draftFilter={draftFilter}
          filterPending={filterPending}
          onDraftChange={setDraftParam}
          onApplyFilter={() => applyFilter()}
          onApplyPatch={applyFilterPatch}
          onResetFilter={resetFilter}
          onQuickFilterPending={() =>
            navigate({ ...filter, status: "pending_spv", tab: "list" })
          }
          onSelectPreset={selectPreset}
          isPresetActive={isPresetActive}
          onReload={() => router.refresh()}
          onGoToInput={() => setTab("input")}
        />
      ) : visibleTab === "input" ? (
        <StatementFormTab
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          categories={categories}
          products={products}
          cashierSuggestions={cashierSuggestions}
          onGoToList={() => setTab("list")}
        />
      ) : visibleTab === "report" ? (
        <StatementReportTab
          role={role}
          outlets={outlets}
          categories={categories}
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
        />
      ) : (
        <StatementManageTab
          userFullName={userFullName}
          spvProfile={spvProfile}
          categories={categories}
          loadError={loadError}
          onReload={() => router.refresh()}
        />
      )}
      <BackToTop />
    </div>
  );
}
