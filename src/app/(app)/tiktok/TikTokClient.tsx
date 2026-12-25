"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Activity, PlayCircle, PlusCircle, Settings2 } from "lucide-react";
import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";
import {
  clearScopedFilterParams,
  copyPersistentUrlParams,
  queryString,
  setScopedFilterParams,
} from "@/lib/urlParams";
import { cn } from "@/lib/utils";
import { TikTokLogsTab } from "./TikTokLogsTab";
import { TikTokManageTab } from "./TikTokManageTab";
import { TikTokMonitoringTab } from "./TikTokMonitoringTab";
import { TikTokRecentTab } from "./TikTokRecentTab";
import {
  getTikTokDefaultRange,
  getTikTokPresetRange,
  type TikTokAccount,
  type TikTokContentLog,
  type TikTokDatePreset,
  type TikTokEditor,
  type TikTokFilter,
  type TikTokMonitoringData,
  type TikTokTab,
} from "./tiktokData";

type Option = { id: string; name: string };

const TABS: Array<{
  key: TikTokTab;
  label: string;
  icon: typeof Activity;
  adminOnly?: boolean;
}> = [
  { key: "recent", label: "Recent Update", icon: PlayCircle, adminOnly: true },
  { key: "monitoring", label: "Monitoring", icon: Activity },
  { key: "logs", label: "Input & Riwayat", icon: PlusCircle },
  { key: "manage", label: "Akun & Tim", icon: Settings2 },
];

export function TikTokClient({
  role,
  myOutletId,
  outlets,
  accounts,
  editors,
  logs,
  monitoring,
  loadError,
  filter,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  accounts: TikTokAccount[];
  editors: TikTokEditor[];
  logs: TikTokContentLog[];
  monitoring: TikTokMonitoringData;
  loadError: string | null;
  filter: TikTokFilter;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [filterPending, startFilterTransition] = useTransition();
  const [visibleTab, setVisibleTab] = useState<TikTokTab>(filter.tab);
  const [draftFilter, setDraftFilter] = useState<TikTokFilter>({
    tab: filter.tab,
    from: filter.from,
    to: filter.to,
    outlet: filter.outlet,
  });

  useEffect(() => {
    setVisibleTab(filter.tab);
    setDraftFilter({
      tab: filter.tab,
      from: filter.from,
      to: filter.to,
      outlet: filter.outlet,
    });
  }, [filter.tab, filter.from, filter.to, filter.outlet]);

  const buildParams = useCallback(
    (nextFilter: TikTokFilter) => {
      const next = new URLSearchParams();
      copyPersistentUrlParams(searchParams, next);
      next.set("tab", nextFilter.tab);
      next.set("from", nextFilter.from);
      next.set("to", nextFilter.to);
      if (nextFilter.outlet) next.set("outlet", nextFilter.outlet);
      setScopedFilterParams("tiktok", next, {
        tab: nextFilter.tab,
        from: nextFilter.from,
        to: nextFilter.to,
        outlet: nextFilter.outlet,
      });
      return next;
    },
    [searchParams],
  );

  const navigate = useCallback(
    (nextFilter: TikTokFilter) => {
      const next = buildParams(nextFilter);
      setVisibleTab(nextFilter.tab);
      startFilterTransition(() => router.push(`/tiktok${queryString(next)}`));
    },
    [buildParams, router],
  );

  const setTab = useCallback(
    (tab: TikTokTab) => {
      const nextFilter = { ...filter, tab };
      setDraftFilter(nextFilter);
      navigate(nextFilter);
    },
    [filter, navigate],
  );

  const setDraftParam = useCallback(
    (key: "from" | "to" | "outlet", value: string) => {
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
    const def = getTikTokDefaultRange();
    const reset: TikTokFilter = {
      tab: visibleTab,
      from: def.from,
      to: def.to,
      outlet: "",
    };
    const next = new URLSearchParams();
    copyPersistentUrlParams(searchParams, next);
    clearScopedFilterParams("tiktok", next);
    setScopedFilterParams("tiktok", next, {
      tab: reset.tab,
      from: reset.from,
      to: reset.to,
      outlet: reset.outlet,
    });
    setDraftFilter(reset);
    startFilterTransition(() => router.push(`/tiktok${queryString(next)}`));
  }, [router, searchParams, visibleTab]);

  const selectPreset = useCallback(
    (preset: TikTokDatePreset) => {
      const range = getTikTokPresetRange(preset);
      const nextFilter: TikTokFilter = {
        ...filter,
        ...range,
        tab: visibleTab,
      };
      setDraftFilter(nextFilter);
      navigate(nextFilter);
    },
    [filter, navigate, visibleTab],
  );

  const isPresetActive = useCallback(
    (preset: TikTokDatePreset) => {
      const range = getTikTokPresetRange(preset);
      return filter.from === range.from && filter.to === range.to;
    },
    [filter.from, filter.to],
  );

  const isSwitchingTab = filterPending && visibleTab !== filter.tab;

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div>
          <h1 className="text-xl font-bold">Monitoring Konten TikTok</h1>
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: "var(--muted)" }}>
            Pantau update konten terakhir per outlet &amp; akun TikTok,
            keaktifan editor, dan riwayat upload harian.
          </p>
        </div>

        <div
          className="inline-flex flex-wrap rounded-md border p-1"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--card)",
          }}
          role="tablist"
          aria-label="Menu Konten TikTok"
        >
          {TABS.filter((item) => !item.adminOnly || role === "super_admin").map((item) => {
            const Icon = item.icon;
            const active = visibleTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded px-3 py-2 text-xs sm:text-sm font-semibold transition",
                  active
                    ? "bg-brand text-white"
                    : "hover:bg-[var(--hover)] text-[color:var(--muted)]",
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
          title="Memuat halaman TikTok"
          rows={6}
          cols={4}
          showHeader={false}
        />
      ) : visibleTab === "recent" && role === "super_admin" ? (
        <TikTokRecentTab
          outlets={outlets}
          accounts={accounts}
          editors={editors}
          logs={logs}
          loadError={loadError}
          filter={filter}
          draftFilter={draftFilter}
          filterPending={filterPending}
          onDraftChange={setDraftParam}
          onApplyFilter={() => applyFilter()}
          onResetFilter={resetFilter}
          onSelectPreset={selectPreset}
          isPresetActive={isPresetActive}
          onReload={() => router.refresh()}
          onGoToLogs={() => setTab("logs")}
        />
      ) : visibleTab === "monitoring" ? (
        <TikTokMonitoringTab
          role={role}
          outlets={outlets}
          monitoring={monitoring}
          loadError={loadError}
          filter={filter}
          draftFilter={draftFilter}
          filterPending={filterPending}
          onDraftChange={setDraftParam}
          onApplyFilter={() => applyFilter()}
          onResetFilter={resetFilter}
          onSelectPreset={selectPreset}
          isPresetActive={isPresetActive}
          onReload={() => router.refresh()}
          onGoToLogs={() => setTab("logs")}
          onGoToManage={() => setTab("manage")}
        />
      ) : visibleTab === "logs" ? (
        <TikTokLogsTab
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          accounts={accounts}
          editors={editors}
          logs={logs}
          loadError={loadError}
          filter={filter}
          draftFilter={draftFilter}
          filterPending={filterPending}
          onDraftChange={setDraftParam}
          onApplyFilter={() => applyFilter()}
          onResetFilter={resetFilter}
          onSelectPreset={selectPreset}
          isPresetActive={isPresetActive}
          onReload={() => router.refresh()}
          onGoToManage={() => setTab("manage")}
        />
      ) : (
        <TikTokManageTab
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          accounts={accounts}
          editors={editors}
          loadError={loadError}
          initialOutletFilter={filter.outlet}
          onReload={() => router.refresh()}
        />
      )}
    </div>
  );
}
