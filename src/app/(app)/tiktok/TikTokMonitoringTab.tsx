"use client";

import { useId, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  Clock,
  ExternalLink,
  Trophy,
  UserX,
  Video,
} from "lucide-react";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FilterBar, type ActiveFilterChip } from "@/components/ui/FilterBar";
import {
  STANDARD_DATE_PRESETS,
  isDateRangeInvalid,
} from "@/lib/filterPresets";
import { isoToWIBDisplay } from "@/lib/date";
import { cn } from "@/lib/utils";
import {
  formatDaysAgoID,
  getTikTokAccountHref,
  getTikTokMonitoringTabCounts,
  hasActiveTikTokFilter,
  resolveTikTokKpiAction,
  type TikTokDatePreset,
  type TikTokEditorLeaderboardItem,
  type TikTokFilter,
  type TikTokKpiKey,
  type TikTokMonitoringData,
  type TikTokMonitoringSubTab,
  type TikTokMonitoringTabCounts,
  type TikTokOutletLeaderboardItem,
  type TikTokOutletRadarItem,
  type TikTokRadarStatusFilter,
  type TikTokZeroContentEditor,
  type UploadHealthStatus,
} from "./tiktokData";

type Option = { id: string; name: string };

const SUB_TAB_ORDER: readonly TikTokMonitoringSubTab[] = [
  "radar",
  "zero_content",
  "editor_leaderboard",
  "outlet_leaderboard",
];

const STATUS_META: Record<
  UploadHealthStatus,
  { label: string; dot: string; text: string }
> = {
  active: {
    label: "Aktif",
    dot: "bg-emerald-500",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  warning: {
    label: "Mulai Jarang",
    dot: "bg-amber-500",
    text: "text-amber-700 dark:text-amber-300",
  },
  stale: {
    label: "Macet / Kosong",
    dot: "bg-red-500",
    text: "text-red-700 dark:text-red-300",
  },
};

const KPI_SUB_TAB: Record<TikTokKpiKey, TikTokMonitoringSubTab> = {
  total_uploads: "editor_leaderboard",
  active_outlets: "outlet_leaderboard",
  attention_accounts: "radar",
  zero_content: "zero_content",
};

function StatusIndicator({ status }: { status: UploadHealthStatus }) {
  const meta = STATUS_META[status];
  if (status === "stale") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-red-700 dark:bg-red-950/50 dark:text-red-300">
        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", meta.dot)} aria-hidden />
        {meta.label}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap",
        meta.text,
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", meta.dot)} aria-hidden />
      {meta.label}
    </span>
  );
}

function StatusFilterButton({
  active = false,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-8 shrink-0 items-center rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
        active
          ? "border-brand bg-brand text-white hover:bg-brand/90"
          : "border-[color:var(--border)] bg-transparent text-[color:var(--fg)] hover:bg-[color:var(--hover)]",
      )}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function MonitoringKpiCard({
  label,
  value,
  subtext,
  valueClassName,
  active,
  onClick,
}: {
  label: string;
  value: string;
  subtext: string;
  valueClassName?: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "card min-w-0 p-3 sm:p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
        active
          ? "border-brand/60 dark:border-red-500/60"
          : "hover:bg-[var(--hover)]",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className="text-xs font-semibold uppercase tracking-wide"
          style={{ color: "var(--muted)" }}
        >
          {label}
        </span>
        {active && (
          <span
            className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand dark:bg-red-400"
            aria-hidden
          />
        )}
      </div>
      <div
        className={cn(
          "mt-1 text-2xl font-bold tabular-nums",
          valueClassName ?? "text-slate-950 dark:text-white",
        )}
      >
        {value}
      </div>
      <div className="mt-0.5 text-xs tabular-nums" style={{ color: "var(--muted)" }}>
        {subtext}
      </div>
    </button>
  );
}

function MonitoringSubTabBar({
  baseId,
  activeTab,
  counts,
  onChange,
}: {
  baseId: string;
  activeTab: TikTokMonitoringSubTab;
  counts: TikTokMonitoringTabCounts;
  onChange: (next: TikTokMonitoringSubTab) => void;
}) {
  const tabRefs = useRef<Partial<Record<TikTokMonitoringSubTab, HTMLButtonElement | null>>>({});

  const items: Array<{
    key: TikTokMonitoringSubTab;
    label: string;
    icon: typeof Clock;
    count: number;
    showAlertDot?: boolean;
    urgentCount?: boolean;
  }> = [
    {
      key: "radar",
      label: "Radar Outlet",
      icon: Clock,
      count: counts.radarTotal,
      showAlertDot: counts.radarStale > 0,
    },
    {
      key: "zero_content",
      label: "Belum Konten",
      icon: UserX,
      count: counts.zeroContent,
      urgentCount: counts.zeroContent > 0,
    },
    {
      key: "editor_leaderboard",
      label: "Editor Terajin",
      icon: Trophy,
      count: counts.editorLeaderboard,
    },
    {
      key: "outlet_leaderboard",
      label: "Performa Outlet",
      icon: BarChart3,
      count: counts.outletLeaderboard,
    },
  ];

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) {
    let nextIndex = currentIndex;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % SUB_TAB_ORDER.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (currentIndex - 1 + SUB_TAB_ORDER.length) % SUB_TAB_ORDER.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = SUB_TAB_ORDER.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const targetKey = SUB_TAB_ORDER[nextIndex];
    onChange(targetKey);
    tabRefs.current[targetKey]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label="Bagian Monitoring TikTok"
      className="flex items-center gap-1 overflow-x-auto border-b px-2 pt-1.5 sm:px-4"
      style={{ borderColor: "var(--border)" }}
    >
      {items.map((item, index) => {
        const Icon = item.icon;
        const active = activeTab === item.key;
        return (
          <button
            key={item.key}
            ref={(el) => {
              tabRefs.current[item.key] = el;
            }}
            id={`${baseId}-tab-${item.key}`}
            type="button"
            role="tab"
            tabIndex={active ? 0 : -1}
            aria-selected={active}
            aria-controls={`${baseId}-panel-${item.key}`}
            onClick={() => onChange(item.key)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={cn(
              "inline-flex min-h-[44px] shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/60",
              active
                ? "border-brand text-slate-950 dark:border-red-400 dark:text-white"
                : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200",
            )}
          >
            <Icon size={15} className="shrink-0" aria-hidden />
            <span>{item.label}</span>
            <span
              className={cn(
                "inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none tabular-nums",
                item.urgentCount
                  ? "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                  : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
              )}
            >
              {item.count.toLocaleString("id-ID")}
            </span>
            {item.showAlertDot && (
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-500"
                title="Ada outlet berstatus Macet / Kosong"
                aria-hidden
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

function RadarPanel({
  outletRadar,
  filteredOutletRadar,
  summary,
  statusFilter,
  onStatusFilterChange,
  onGoToLogs,
  onGoToManage,
}: {
  outletRadar: TikTokOutletRadarItem[];
  filteredOutletRadar: TikTokOutletRadarItem[];
  summary: TikTokMonitoringData["summary"];
  statusFilter: TikTokRadarStatusFilter;
  onStatusFilterChange: (status: TikTokRadarStatusFilter) => void;
  onGoToLogs: () => void;
  onGoToManage: () => void;
}) {
  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h2 className="text-base font-bold flex items-center gap-2 text-slate-950 dark:text-white">
            <Clock size={17} aria-hidden />
            Radar Update Terakhir per Outlet &amp; Akun
          </h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
            Urutan paling lama belum upload. Hijau &le; 2 hari · Kuning 3–5 hari ·
            Merah &gt; 5 hari / kosong.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: "all", label: `Semua (${outletRadar.length})` },
              { key: "stale", label: `Macet (${summary.staleOutlets})` },
              {
                key: "warning",
                label: `Mulai Jarang (${summary.warningOutlets})`,
              },
              { key: "active", label: `Aktif (${summary.activeOutlets})` },
            ] as const
          ).map((item) => (
            <StatusFilterButton
              key={item.key}
              active={statusFilter === item.key}
              onClick={() => onStatusFilterChange(item.key)}
            >
              {item.label}
            </StatusFilterButton>
          ))}
        </div>
      </div>

      {filteredOutletRadar.length === 0 ? (
        <EmptyState
          embedded
          icon={Clock}
          title="Tidak ada outlet pada status ini"
          description="Ubah filter status atau outlet untuk melihat radar update konten."
        />
      ) : (
        <div className="space-y-3">
          {filteredOutletRadar.map((outlet) => (
            <div
              key={outlet.outletId}
              className="rounded-xl bg-slate-50/90 p-3 sm:p-4 space-y-3 dark:bg-slate-800/45"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-slate-950 dark:text-white">
                      {outlet.outletName}
                    </h3>
                    <StatusIndicator status={outlet.status} />
                    <span className="badge tabular-nums">
                      {outlet.accountCount.toLocaleString("id-ID")} akun
                    </span>
                    <span className="badge tabular-nums">
                      {outlet.uploadsInPeriod.toLocaleString("id-ID")} konten
                    </span>
                  </div>
                  <div
                    className="text-xs flex flex-wrap items-center gap-x-3 gap-y-1"
                    style={{ color: "var(--muted)" }}
                  >
                    <span className="tabular-nums">
                      Update terakhir:{" "}
                      <strong style={{ color: "var(--fg)" }}>
                        {formatDaysAgoID(outlet.daysSinceLastUpload)}
                      </strong>
                      {outlet.lastUploadedAt
                        ? ` (${isoToWIBDisplay(outlet.lastUploadedAt)})`
                        : ""}
                    </span>
                    {outlet.lastAccountUsername && (
                      <span>Akun: @{outlet.lastAccountUsername}</span>
                    )}
                    {outlet.lastEditorName && (
                      <span>Editor: {outlet.lastEditorName}</span>
                    )}
                    {outlet.lastVideoUrl && (
                      <a
                        href={outlet.lastVideoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-red-600 hover:underline dark:text-red-400"
                      >
                        Lihat video terakhir
                        <ExternalLink size={12} aria-hidden />
                      </a>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-outline h-8 px-2.5 text-xs shrink-0"
                  onClick={onGoToLogs}
                >
                  <Video size={13} aria-hidden />
                  Catat Upload
                </button>
              </div>

              {outlet.accounts.length === 0 ? (
                <div
                  className="rounded-xl bg-[var(--card)] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  style={{
                    color: "var(--muted)",
                    boxShadow: "var(--shadow-control)",
                  }}
                >
                  <span>Outlet ini belum memiliki akun TikTok aktif.</span>
                  <button
                    type="button"
                    className="font-semibold text-red-600 hover:underline dark:text-red-400"
                    onClick={onGoToManage}
                  >
                    Tambah Akun &amp; Tim &rarr;
                  </button>
                </div>
              ) : (
                <>
                  {/* Kartu mobile */}
                  <div className="space-y-2 sm:hidden">
                    {outlet.accounts.map((acc) => (
                      <div
                        key={acc.accountId}
                        className="rounded-xl bg-[var(--card)] p-3 space-y-2"
                        style={{ boxShadow: "var(--shadow-control)" }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <a
                              href={getTikTokAccountHref(
                                acc.username,
                                acc.accountUrl,
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-full items-center gap-1 text-sm font-semibold text-slate-950 hover:underline dark:text-white"
                            >
                              <span className="truncate">@{acc.username}</span>
                              <ExternalLink size={12} className="shrink-0" aria-hidden />
                            </a>
                            {acc.displayName && (
                              <div
                                className="truncate text-xs"
                                style={{ color: "var(--muted)" }}
                              >
                                {acc.displayName}
                              </div>
                            )}
                          </div>
                          <StatusIndicator status={acc.status} />
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <div style={{ color: "var(--muted)" }}>
                              Update Terakhir
                            </div>
                            <div className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                              {formatDaysAgoID(acc.daysSinceLastUpload)}
                            </div>
                            {acc.lastUploadedAt && (
                              <div
                                className="tabular-nums"
                                style={{ color: "var(--muted)" }}
                              >
                                {isoToWIBDisplay(acc.lastUploadedAt)}
                              </div>
                            )}
                          </div>
                          <div className="text-right">
                            <div style={{ color: "var(--muted)" }}>
                              Konten Periode
                            </div>
                            <div className="text-sm font-bold tabular-nums text-slate-950 dark:text-white">
                              {acc.uploadsInPeriod.toLocaleString("id-ID")}
                            </div>
                          </div>
                        </div>
                        <div
                          className="flex items-center justify-between gap-2 border-t pt-2 text-xs"
                          style={{ borderColor: "var(--border)" }}
                        >
                          <span className="truncate" style={{ color: "var(--muted)" }}>
                            Editor:{" "}
                            <span style={{ color: "var(--fg)" }}>
                              {acc.lastEditorName || "-"}
                            </span>
                          </span>
                          {acc.lastVideoUrl ? (
                            <a
                              href={acc.lastVideoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex shrink-0 items-center gap-1 font-medium text-red-600 hover:underline dark:text-red-400"
                            >
                              Video
                              <ExternalLink size={12} aria-hidden />
                            </a>
                          ) : (
                            <span style={{ color: "var(--muted)" }}>-</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Tabel tablet & desktop */}
                  <div
                    className="hidden sm:block overflow-x-auto rounded-xl bg-[var(--card)]"
                    style={{ boxShadow: "var(--shadow-control)" }}
                  >
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Akun TikTok</th>
                          <th>Status</th>
                          <th>Update Terakhir</th>
                          <th>Editor Terakhir</th>
                          <th className="text-right">Konten Periode</th>
                          <th className="text-right">Bukti</th>
                        </tr>
                      </thead>
                      <tbody>
                        {outlet.accounts.map((acc) => (
                          <tr key={acc.accountId}>
                            <td>
                              <a
                                href={getTikTokAccountHref(
                                  acc.username,
                                  acc.accountUrl,
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold inline-flex items-center gap-1 hover:underline"
                              >
                                @{acc.username}
                                <ExternalLink size={12} aria-hidden />
                              </a>
                              {acc.displayName && (
                                <div
                                  className="text-xs"
                                  style={{ color: "var(--muted)" }}
                                >
                                  {acc.displayName}
                                </div>
                              )}
                            </td>
                            <td>
                              <StatusIndicator status={acc.status} />
                            </td>
                            <td className="tabular-nums">
                              <div className="font-medium">
                                {formatDaysAgoID(acc.daysSinceLastUpload)}
                              </div>
                              {acc.lastUploadedAt && (
                                <div
                                  className="text-xs"
                                  style={{ color: "var(--muted)" }}
                                >
                                  {isoToWIBDisplay(acc.lastUploadedAt)}
                                </div>
                              )}
                            </td>
                            <td>{acc.lastEditorName || "-"}</td>
                            <td className="text-right font-semibold tabular-nums">
                              {acc.uploadsInPeriod.toLocaleString("id-ID")}
                            </td>
                            <td className="text-right">
                              {acc.lastVideoUrl ? (
                                <a
                                  href={acc.lastVideoUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                                >
                                  Video
                                  <ExternalLink size={12} aria-hidden />
                                </a>
                              ) : (
                                <span
                                  className="text-xs"
                                  style={{ color: "var(--muted)" }}
                                >
                                  -
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ZeroContentPanel({
  editors,
  totalActiveEditors,
  from,
  to,
  onGoToManage,
}: {
  editors: TikTokZeroContentEditor[];
  totalActiveEditors: number;
  from: string;
  to: string;
  onGoToManage: () => void;
}) {
  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold flex items-center gap-2 text-slate-950 dark:text-white">
            <UserX size={17} className="text-red-600 dark:text-red-400" aria-hidden />
            Belum Membuat Konten (0 Konten di Periode)
          </h2>
          <p className="text-xs mt-0.5 tabular-nums" style={{ color: "var(--muted)" }}>
            Anggota tim aktif yang belum tercatat mengedit konten pada {from} s/d{" "}
            {to}.
          </p>
        </div>
        <span className="badge font-semibold tabular-nums">
          {editors.length.toLocaleString("id-ID")} anggota
        </span>
      </div>

      {totalActiveEditors === 0 ? (
        <EmptyState
          embedded
          icon={UserX}
          title="Belum ada anggota tim / editor terdaftar"
          description="Tambahkan nama tim kasir di tab Akun & Tim agar sistem dapat memantau siapa yang belum membuat konten."
          action={
            <button
              type="button"
              className="btn-primary"
              onClick={onGoToManage}
            >
              Atur Akun &amp; Tim
            </button>
          }
        />
      ) : editors.length === 0 ? (
        <div className="rounded-xl bg-emerald-50/90 p-3.5 text-sm text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200 flex items-center gap-2.5">
          <CheckCircle2
            size={18}
            className="shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden
          />
          <span>
            Semua anggota tim aktif ({totalActiveEditors.toLocaleString("id-ID")}{" "}
            orang) sudah berkontribusi membuat konten pada periode ini.
          </span>
        </div>
      ) : (
        <>
          {/* Kartu mobile */}
          <div className="space-y-2 sm:hidden">
            {editors.map((editor) => {
              const isRecentGap =
                editor.daysSinceLastUpload !== null &&
                editor.daysSinceLastUpload <= 5;
              return (
                <div
                  key={editor.editorId}
                  className="rounded-xl bg-slate-50/90 p-3 space-y-1.5 dark:bg-slate-800/45"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-950 dark:text-white truncate">
                        {editor.editorName}
                      </div>
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        {editor.outletName}
                      </div>
                    </div>
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums whitespace-nowrap",
                        isRecentGap
                          ? "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
                          : "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300",
                      )}
                    >
                      {formatDaysAgoID(editor.daysSinceLastUpload)}
                    </span>
                  </div>
                  <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                    Upload terakhir:{" "}
                    <span style={{ color: "var(--fg)" }}>
                      {editor.lastUploadedAt
                        ? isoToWIBDisplay(editor.lastUploadedAt)
                        : "Belum pernah tercatat"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tabel tablet & desktop */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Nama Anggota</th>
                  <th>Outlet</th>
                  <th>Upload Terakhir (Keseluruhan)</th>
                  <th>Lama Tidak Upload</th>
                </tr>
              </thead>
              <tbody>
                {editors.map((editor) => {
                  const isRecentGap =
                    editor.daysSinceLastUpload !== null &&
                    editor.daysSinceLastUpload <= 5;
                  return (
                    <tr key={editor.editorId}>
                      <td className="font-semibold">{editor.editorName}</td>
                      <td>{editor.outletName}</td>
                      <td className="tabular-nums">
                        {editor.lastUploadedAt ? (
                          isoToWIBDisplay(editor.lastUploadedAt)
                        ) : (
                          <span style={{ color: "var(--muted)" }}>
                            Belum pernah tercatat
                          </span>
                        )}
                      </td>
                      <td>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums whitespace-nowrap",
                            isRecentGap
                              ? "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
                              : "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300",
                          )}
                        >
                          {formatDaysAgoID(editor.daysSinceLastUpload)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function getRankBadgeClass(index: number) {
  if (index === 0) {
    return "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200";
  }
  if (index === 1) {
    return "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100";
  }
  if (index === 2) {
    return "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200";
  }
  return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
}

function EditorLeaderboardPanel({
  rows,
}: {
  rows: TikTokEditorLeaderboardItem[];
}) {
  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="text-base font-bold flex items-center gap-2 text-slate-950 dark:text-white">
          <Trophy
            size={17}
            className="text-amber-600 dark:text-amber-400"
            aria-hidden
          />
          Leaderboard Editor Terajin
        </h2>
        <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
          Peringkat berdasarkan jumlah video dan konsistensi hari aktif di
          periode ini.
        </p>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          embedded
          icon={Trophy}
          title="Belum ada konten di periode ini"
          description="Belum ada log upload yang dicatat pada rentang tanggal terpilih."
        />
      ) : (
        <>
          {/* Kartu mobile */}
          <div className="space-y-2 sm:hidden">
            {rows.map((row, idx) => (
              <div
                key={row.editorId}
                className="rounded-xl bg-slate-50/90 p-3 space-y-2.5 dark:bg-slate-800/45"
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                      getRankBadgeClass(idx),
                    )}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-sm text-slate-950 dark:text-white truncate">
                        {row.editorName}
                      </span>
                      {!row.isActive && (
                        <span
                          className="inline-flex items-center gap-1 text-[11px] font-medium"
                          style={{ color: "var(--muted)" }}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-slate-400 dark:bg-slate-500"
                            aria-hidden
                          />
                          Nonaktif
                        </span>
                      )}
                    </div>
                    <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                      {row.outletName} ·{" "}
                      {row.accountsContributed.toLocaleString("id-ID")} akun
                    </div>
                  </div>
                </div>
                <div
                  className="grid grid-cols-3 gap-2 border-t pt-2 text-xs"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div>
                    <div style={{ color: "var(--muted)" }}>Konten</div>
                    <div className="font-bold text-sm tabular-nums text-slate-950 dark:text-white">
                      {row.uploadsInPeriod.toLocaleString("id-ID")}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "var(--muted)" }}>Hari Aktif</div>
                    <div className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {row.activeDays.toLocaleString("id-ID")} hr
                    </div>
                  </div>
                  <div className="text-right">
                    <div style={{ color: "var(--muted)" }}>Terakhir</div>
                    <div className="tabular-nums text-slate-900 dark:text-slate-100">
                      {row.lastUploadedAt
                        ? isoToWIBDisplay(row.lastUploadedAt)
                        : "-"}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Tabel tablet & desktop (full-width) */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th className="w-12">#</th>
                  <th>Nama Editor</th>
                  <th>Outlet</th>
                  <th className="text-right">Konten</th>
                  <th className="text-right">Hari Aktif</th>
                  <th className="text-right">Terakhir</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={row.editorId}>
                    <td>
                      <span
                        className={cn(
                          "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                          getRankBadgeClass(idx),
                        )}
                      >
                        {idx + 1}
                      </span>
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        <span>{row.editorName}</span>
                        {!row.isActive && (
                          <span
                            className="inline-flex items-center gap-1 text-xs font-medium"
                            style={{ color: "var(--muted)" }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-slate-400 dark:bg-slate-500"
                              aria-hidden
                            />
                            Nonaktif
                          </span>
                        )}
                      </div>
                      <div
                        className="text-xs tabular-nums"
                        style={{ color: "var(--muted)" }}
                      >
                        {row.accountsContributed.toLocaleString("id-ID")} akun
                        berkontribusi
                      </div>
                    </td>
                    <td>{row.outletName}</td>
                    <td className="text-right font-bold tabular-nums">
                      {row.uploadsInPeriod.toLocaleString("id-ID")}
                    </td>
                    <td className="text-right tabular-nums">
                      {row.activeDays.toLocaleString("id-ID")} hr
                    </td>
                    <td className="text-right text-xs tabular-nums whitespace-nowrap">
                      {row.lastUploadedAt
                        ? isoToWIBDisplay(row.lastUploadedAt)
                        : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function OutletLeaderboardPanel({
  rows,
}: {
  rows: TikTokOutletLeaderboardItem[];
}) {
  const maxUploads = Math.max(1, ...rows.map((r) => r.uploadsInPeriod));

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="text-base font-bold flex items-center gap-2 text-slate-950 dark:text-white">
          <BarChart3 size={17} aria-hidden />
          Performa Konten per Outlet
        </h2>
        <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
          Perbandingan total konten dan partisipasi anggota tim antar outlet.
        </p>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          embedded
          icon={BarChart3}
          title="Belum ada data outlet"
          description="Belum ada outlet yang tercatat."
        />
      ) : (
        <>
          {/* Kartu mobile */}
          <div className="space-y-2 sm:hidden">
            {rows.map((row) => {
              const ratio = Math.min(100, (row.uploadsInPeriod / maxUploads) * 100);
              return (
                <div
                  key={row.outletId}
                  className="rounded-xl bg-slate-50/90 p-3 space-y-2.5 dark:bg-slate-800/45"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-950 dark:text-white truncate">
                        {row.outletName}
                      </div>
                      <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                        {row.accountCount.toLocaleString("id-ID")} akun ·{" "}
                        {formatDaysAgoID(row.daysSinceLastUpload)}
                      </div>
                    </div>
                    <StatusIndicator status={row.status} />
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/90 dark:bg-slate-700/70">
                    <div
                      className="h-full rounded-full bg-brand/75 dark:bg-red-400/80"
                      style={{
                        width: `${Math.max(ratio, row.uploadsInPeriod ? 4 : 0)}%`,
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div style={{ color: "var(--muted)" }}>Konten</div>
                      <div className="font-bold text-sm tabular-nums text-slate-950 dark:text-white">
                        {row.uploadsInPeriod.toLocaleString("id-ID")}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: "var(--muted)" }}>Editor Aktif</div>
                      <div className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {row.activeEditorsInPeriod}/{row.totalActiveEditors}
                      </div>
                    </div>
                    <div className="text-right">
                      <div style={{ color: "var(--muted)" }}>Hari Aktif</div>
                      <div className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {row.activeDays.toLocaleString("id-ID")} hr
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tabel tablet & desktop (full-width) */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Outlet</th>
                  <th>Status</th>
                  <th className="w-56 text-right">Konten</th>
                  <th className="text-right">Editor Aktif</th>
                  <th className="text-right">Hari Aktif</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const ratio = Math.min(
                    100,
                    (row.uploadsInPeriod / maxUploads) * 100,
                  );
                  return (
                    <tr key={row.outletId}>
                      <td>
                        <div className="font-semibold">{row.outletName}</div>
                        <div
                          className="text-xs tabular-nums"
                          style={{ color: "var(--muted)" }}
                        >
                          {row.accountCount.toLocaleString("id-ID")} akun ·{" "}
                          {formatDaysAgoID(row.daysSinceLastUpload)}
                        </div>
                      </td>
                      <td>
                        <StatusIndicator status={row.status} />
                      </td>
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-3">
                          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200/90 dark:bg-slate-700/70">
                            <div
                              className="h-full rounded-full bg-brand/75 dark:bg-red-400/80"
                              style={{
                                width: `${Math.max(
                                  ratio,
                                  row.uploadsInPeriod ? 4 : 0,
                                )}%`,
                              }}
                            />
                          </div>
                          <span className="min-w-[2.5rem] font-bold tabular-nums">
                            {row.uploadsInPeriod.toLocaleString("id-ID")}
                          </span>
                        </div>
                      </td>
                      <td className="text-right tabular-nums">
                        {row.activeEditorsInPeriod}/{row.totalActiveEditors}
                      </td>
                      <td className="text-right tabular-nums">
                        {row.activeDays.toLocaleString("id-ID")} hr
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export function TikTokMonitoringTab({
  role,
  outlets,
  monitoring,
  loadError,
  filter,
  draftFilter,
  filterPending,
  onDraftChange,
  onApplyFilter,
  onApplyPatch,
  onResetFilter,
  onSelectPreset,
  isPresetActive,
  onReload,
  onGoToLogs,
  onGoToManage,
}: {
  role: "super_admin" | "kasir";
  outlets: Option[];
  monitoring: TikTokMonitoringData;
  loadError: string | null;
  filter: TikTokFilter;
  draftFilter: TikTokFilter;
  filterPending: boolean;
  onDraftChange: (key: "from" | "to" | "outlet", value: string) => void;
  onApplyFilter: () => void;
  onApplyPatch: (patch: Partial<TikTokFilter>) => void;
  onResetFilter: () => void;
  onSelectPreset: (preset: TikTokDatePreset) => void;
  isPresetActive: (preset: TikTokDatePreset) => boolean;
  onReload: () => void;
  onGoToLogs: () => void;
  onGoToManage: () => void;
}) {
  const baseId = useId();
  const outletFilterId = useId();
  const [activeSubTab, setActiveSubTab] =
    useState<TikTokMonitoringSubTab>("radar");
  const [statusFilter, setStatusFilter] =
    useState<TikTokRadarStatusFilter>("all");

  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet;
  const hasActiveFilter = hasActiveTikTokFilter(filter);
  const showReset = hasActiveFilter || hasDraftChanges;

  const {
    summary,
    outletRadar,
    zeroContentEditors,
    editorLeaderboard,
    outletLeaderboard,
  } = monitoring;

  const tabCounts = useMemo(
    () => getTikTokMonitoringTabCounts(monitoring),
    [monitoring],
  );

  const filteredOutletRadar = useMemo(() => {
    if (statusFilter === "all") return outletRadar;
    return outletRadar.filter((item) => item.status === statusFilter);
  }, [outletRadar, statusFilter]);

  const attentionCount = summary.warningAccounts + summary.staleAccounts;

  function handleKpiClick(kpi: TikTokKpiKey) {
    const action = resolveTikTokKpiAction(kpi, summary);
    setActiveSubTab(action.subTab);
    if (action.radarStatus) {
      setStatusFilter(action.radarStatus);
    }
  }

  return (
    <div className="space-y-4">
      <FilterBar
        title="Filter Periode Monitoring"
        from={filter.from}
        to={filter.to}
        presets={STANDARD_DATE_PRESETS}
        isPresetActive={isPresetActive}
        onSelectPreset={onSelectPreset}
        activeChips={
          (role === "super_admin" && filter.outlet
            ? [
                {
                  key: "outlet",
                  label: "Outlet",
                  value:
                    outlets.find((o) => o.id === filter.outlet)?.name ??
                    "Terpilih",
                  onRemove: () => onApplyPatch({ outlet: "" }),
                },
              ]
            : []) satisfies ActiveFilterChip[]
        }
        hasDraftChanges={hasDraftChanges}
        showReset={showReset}
        loading={filterPending}
        applyDisabled={isDateRangeInvalid(draftFilter.from, draftFilter.to)}
        onApply={onApplyFilter}
        onReset={onResetFilter}
        extraHeaderBadge={
          filter.rangeWasReversed ? (
            <span className="badge">Rentang tanggal disesuaikan</span>
          ) : undefined
        }
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <DateRangePicker
            from={draftFilter.from}
            to={draftFilter.to}
            onFromChange={(val) => onDraftChange("from", val)}
            onToChange={(val) => onDraftChange("to", val)}
          />
          {role === "super_admin" && (
            <div className="min-w-0">
              <label className="label mb-1 block" htmlFor={outletFilterId}>
                Outlet
              </label>
              <select
                id={outletFilterId}
                className="input"
                value={draftFilter.outlet}
                onChange={(e) => onDraftChange("outlet", e.target.value)}
              >
                <option value="">Semua outlet</option>
                {outlets.map((outlet) => (
                  <option key={outlet.id} value={outlet.id}>
                    {outlet.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </FilterBar>

      {loadError && (
        <ErrorState
          title="Data monitoring TikTok gagal dimuat"
          message={loadError}
          onRetry={onReload}
          retryText="Muat ulang"
        />
      )}

      {!loadError && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MonitoringKpiCard
              label="Total Konten"
              value={summary.totalUploads.toLocaleString("id-ID")}
              subtext={`${filter.from} s/d ${filter.to}`}
              active={activeSubTab === KPI_SUB_TAB.total_uploads}
              onClick={() => handleKpiClick("total_uploads")}
            />
            <MonitoringKpiCard
              label="Outlet Aktif"
              value={`${summary.activeOutlets}/${summary.totalOutlets}`}
              subtext={`${summary.warningOutlets} jarang · ${summary.staleOutlets} macet`}
              valueClassName="text-emerald-700 dark:text-emerald-400"
              active={activeSubTab === KPI_SUB_TAB.active_outlets}
              onClick={() => handleKpiClick("active_outlets")}
            />
            <MonitoringKpiCard
              label="Akun Jarang / Macet"
              value={attentionCount.toLocaleString("id-ID")}
              subtext={`dari ${summary.totalAccounts} akun aktif`}
              valueClassName={
                attentionCount > 0
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-emerald-700 dark:text-emerald-400"
              }
              active={activeSubTab === KPI_SUB_TAB.attention_accounts}
              onClick={() => handleKpiClick("attention_accounts")}
            />
            <MonitoringKpiCard
              label="Belum Bikin Konten"
              value={summary.zeroContentEditorsCount.toLocaleString("id-ID")}
              subtext={`dari ${summary.totalActiveEditors} anggota tim aktif`}
              valueClassName={
                summary.zeroContentEditorsCount > 0
                  ? "text-red-600 dark:text-red-400"
                  : "text-emerald-700 dark:text-emerald-400"
              }
              active={activeSubTab === KPI_SUB_TAB.zero_content}
              onClick={() => handleKpiClick("zero_content")}
            />
          </div>

          <section className="card overflow-hidden">
            <MonitoringSubTabBar
              baseId={baseId}
              activeTab={activeSubTab}
              counts={tabCounts}
              onChange={setActiveSubTab}
            />

            <div
              id={`${baseId}-panel-${activeSubTab}`}
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-${activeSubTab}`}
              className="p-3 sm:p-4"
            >
              {activeSubTab === "radar" && (
                <RadarPanel
                  outletRadar={outletRadar}
                  filteredOutletRadar={filteredOutletRadar}
                  summary={summary}
                  statusFilter={statusFilter}
                  onStatusFilterChange={setStatusFilter}
                  onGoToLogs={onGoToLogs}
                  onGoToManage={onGoToManage}
                />
              )}
              {activeSubTab === "zero_content" && (
                <ZeroContentPanel
                  editors={zeroContentEditors}
                  totalActiveEditors={summary.totalActiveEditors}
                  from={filter.from}
                  to={filter.to}
                  onGoToManage={onGoToManage}
                />
              )}
              {activeSubTab === "editor_leaderboard" && (
                <EditorLeaderboardPanel rows={editorLeaderboard} />
              )}
              {activeSubTab === "outlet_leaderboard" && (
                <OutletLeaderboardPanel rows={outletLeaderboard} />
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
