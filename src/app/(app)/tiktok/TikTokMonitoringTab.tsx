"use client";

import { useId, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Trophy,
  UserX,
  Video,
  X,
} from "lucide-react";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import {
  MobileDateSummary,
  MobileFilterToggle,
} from "@/components/ui/MobileFilterToggle";
import { isoToWIBDisplay } from "@/lib/date";
import { cn } from "@/lib/utils";
import {
  formatDaysAgoID,
  getTikTokAccountHref,
  hasActiveTikTokFilter,
  type TikTokDatePreset,
  type TikTokFilter,
  type TikTokMonitoringData,
  type UploadHealthStatus,
} from "./tiktokData";

type Option = { id: string; name: string };
type RadarStatusFilter = "all" | UploadHealthStatus;

const STATUS_STYLE: Record<
  UploadHealthStatus,
  { label: string; dot: string; badge: string }
> = {
  active: {
    label: "Aktif",
    dot: "bg-emerald-500",
    badge:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200",
  },
  warning: {
    label: "Mulai Jarang",
    dot: "bg-amber-500",
    badge:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200",
  },
  stale: {
    label: "Macet / Kosong",
    dot: "bg-red-500",
    badge:
      "border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200",
  },
};

function StatusBadge({ status }: { status: UploadHealthStatus }) {
  const cfg = STATUS_STYLE[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
        cfg.badge,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", cfg.dot)} aria-hidden />
      {cfg.label}
    </span>
  );
}

function PresetButton({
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
        "btn-outline px-2.5 py-1.5 text-xs whitespace-nowrap transition-colors",
        active &&
          "border-red-700 bg-red-700 text-white hover:bg-red-800 dark:border-red-500 dark:bg-red-600 dark:text-white dark:hover:bg-red-700",
      )}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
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
  onResetFilter: () => void;
  onSelectPreset: (preset: TikTokDatePreset) => void;
  isPresetActive: (preset: TikTokDatePreset) => boolean;
  onReload: () => void;
  onGoToLogs: () => void;
  onGoToManage: () => void;
}) {
  const outletFilterId = useId();
  const [statusFilter, setStatusFilter] = useState<RadarStatusFilter>("all");
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet;
  const hasActiveFilter = hasActiveTikTokFilter(filter);
  const showReset = hasActiveFilter || hasDraftChanges;

  const { summary, outletRadar, zeroContentEditors, editorLeaderboard, outletLeaderboard } =
    monitoring;

  const filteredOutletRadar = useMemo(() => {
    if (statusFilter === "all") return outletRadar;
    return outletRadar.filter((item) => item.status === statusFilter);
  }, [outletRadar, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="card p-3 sm:p-4 space-y-2.5 sm:space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <MobileFilterToggle
            open={mobileFilterOpen}
            onToggle={() => setMobileFilterOpen((o) => !o)}
            activeCount={filter.outlet ? 1 : 0}
            desktopTitle="Filter Periode Monitoring"
            loading={filterPending}
          />
          <div
            className={cn(
              "flex flex-wrap items-center gap-2",
              !mobileFilterOpen && !hasDraftChanges && "hidden sm:flex",
            )}
          >
            {showReset && (
              <button
                type="button"
                className="btn-ghost h-9 px-3 text-xs sm:text-sm"
                onClick={onResetFilter}
              >
                <X size={14} />
                Reset
              </button>
            )}
            <button
              type="button"
              className="btn-primary h-9 px-3 text-xs sm:text-sm"
              onClick={() => {
                onApplyFilter();
                setMobileFilterOpen(false);
              }}
              disabled={!hasDraftChanges || filterPending}
            >
              Terapkan Filter
            </button>
          </div>
        </div>

        <MobileDateSummary
          open={mobileFilterOpen}
          from={filter.from}
          to={filter.to}
        />

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          <PresetButton
            active={isPresetActive("today")}
            onClick={() => onSelectPreset("today")}
          >
            Hari ini
          </PresetButton>
          <PresetButton
            active={isPresetActive("7d")}
            onClick={() => onSelectPreset("7d")}
          >
            7H
          </PresetButton>
          <PresetButton
            active={isPresetActive("30d")}
            onClick={() => onSelectPreset("30d")}
          >
            30H
          </PresetButton>
          <PresetButton
            active={isPresetActive("month")}
            onClick={() => onSelectPreset("month")}
          >
            Bulan ini
          </PresetButton>
          <PresetButton
            active={isPresetActive("lastMonth")}
            onClick={() => onSelectPreset("lastMonth")}
          >
            Bulan lalu
          </PresetButton>
        </div>

        <div
          className={cn(
            "grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3",
            mobileFilterOpen ? "grid" : "hidden sm:grid",
          )}
        >
          <DateRangePicker
            from={draftFilter.from}
            to={draftFilter.to}
            onFromChange={(val) => onDraftChange("from", val)}
            onToChange={(val) => onDraftChange("to", val)}
          />
          {role === "super_admin" && (
            <div>
              <label className="label" htmlFor={outletFilterId}>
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
      </div>

      {filter.rangeWasReversed && (
        <div className="card p-3 flex items-center gap-2 text-sm">
          <AlertTriangle size={16} className="text-amber-600 shrink-0" />
          <span>
            Tanggal &quot;Dari&quot; lebih besar dari &quot;Sampai&quot;;
            sistem otomatis menukar urutan untuk query.
          </span>
        </div>
      )}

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
            <div className="card p-3 sm:p-4">
              <div
                className="text-xs font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Total Konten
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums">
                {summary.totalUploads.toLocaleString("id-ID")}
              </div>
              <div className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                {filter.from} s/d {filter.to}
              </div>
            </div>

            <div className="card p-3 sm:p-4">
              <div
                className="text-xs font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Outlet Aktif
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {summary.activeOutlets}/{summary.totalOutlets}
              </div>
              <div className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                {summary.warningOutlets} jarang · {summary.staleOutlets} macet
              </div>
            </div>

            <div className="card p-3 sm:p-4">
              <div
                className="text-xs font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Akun Jarang / Macet
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {(summary.warningAccounts + summary.staleAccounts).toLocaleString(
                  "id-ID",
                )}
              </div>
              <div className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                dari {summary.totalAccounts} akun aktif
              </div>
            </div>

            <div className="card p-3 sm:p-4">
              <div
                className="text-xs font-semibold uppercase"
                style={{ color: "var(--muted)" }}
              >
                Belum Bikin Konten
              </div>
              <div
                className={cn(
                  "mt-1 text-2xl font-bold tabular-nums",
                  summary.zeroContentEditorsCount > 0
                    ? "text-red-600 dark:text-red-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              >
                {summary.zeroContentEditorsCount.toLocaleString("id-ID")}
              </div>
              <div className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                dari {summary.totalActiveEditors} anggota tim aktif
              </div>
            </div>
          </div>

          {/* Radar Update Terakhir */}
          <div className="card p-3 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Clock size={17} />
                  Radar Update Terakhir per Outlet &amp; Akun
                </h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  Diurutkan dari yang paling lama belum upload. Hijau &le; 2 hari ·
                  Kuning 3-5 hari · Merah &gt; 5 hari / belum pernah upload.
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
                  <PresetButton
                    key={item.key}
                    active={statusFilter === item.key}
                    onClick={() => setStatusFilter(item.key)}
                  >
                    {item.label}
                  </PresetButton>
                ))}
              </div>
            </div>

            {filteredOutletRadar.length === 0 ? (
              <EmptyState
                title="Tidak ada outlet pada status ini"
                description="Ubah filter status atau outlet untuk melihat radar update konten."
              />
            ) : (
              <div className="space-y-3">
                {filteredOutletRadar.map((outlet) => (
                  <div
                    key={outlet.outletId}
                    className="rounded-lg border p-3 space-y-2.5"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm sm:text-base font-bold">
                            {outlet.outletName}
                          </h3>
                          <StatusBadge status={outlet.status} />
                          <span className="badge">
                            {outlet.accountCount} akun
                          </span>
                          <span className="badge">
                            {outlet.uploadsInPeriod} konten di periode
                          </span>
                        </div>
                        <div
                          className="text-xs flex flex-wrap items-center gap-x-3 gap-y-1"
                          style={{ color: "var(--muted)" }}
                        >
                          <span>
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
                              className="inline-flex items-center gap-1 font-medium text-red-700 hover:underline dark:text-red-400"
                            >
                              Lihat video terakhir
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-outline h-8 px-2.5 text-xs shrink-0"
                        onClick={onGoToLogs}
                      >
                        <Video size={13} />
                        Catat Upload
                      </button>
                    </div>

                    {outlet.accounts.length === 0 ? (
                      <div
                        className="rounded-md border border-dashed px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                        style={{
                          borderColor: "var(--border)",
                          color: "var(--muted)",
                        }}
                      >
                        <span>
                          Outlet ini belum memiliki akun TikTok aktif.
                        </span>
                        <button
                          type="button"
                          className="font-semibold text-red-700 hover:underline dark:text-red-400"
                          onClick={onGoToManage}
                        >
                          Tambah Akun &amp; Tim &rarr;
                        </button>
                      </div>
                    ) : (
                      <div
                        className="overflow-auto rounded-md border"
                        style={{ borderColor: "var(--border)" }}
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
                                    <ExternalLink size={12} />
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
                                  <StatusBadge status={acc.status} />
                                </td>
                                <td>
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
                                      className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline dark:text-red-400"
                                    >
                                      Video
                                      <ExternalLink size={12} />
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
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Watchlist: Siapa yang Tidak Membuat Konten */}
          <div className="card p-3 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <UserX size={17} className="text-red-600 dark:text-red-400" />
                  Belum Membuat Konten (0 Konten di Periode)
                </h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  Daftar anggota tim aktif yang belum tercatat mengedit konten
                  pada {filter.from} s/d {filter.to}.
                </p>
              </div>
              <span className="badge font-semibold">
                {zeroContentEditors.length} anggota
              </span>
            </div>

            {summary.totalActiveEditors === 0 ? (
              <EmptyState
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
            ) : zeroContentEditors.length === 0 ? (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
                <span>
                  Semua anggota tim aktif ({summary.totalActiveEditors} orang)
                  sudah berkontribusi membuat konten pada periode ini.
                </span>
              </div>
            ) : (
              <div
                className="overflow-auto rounded-md border"
                style={{ borderColor: "var(--border)" }}
              >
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
                    {zeroContentEditors.map((editor) => (
                      <tr key={editor.editorId}>
                        <td className="font-semibold">{editor.editorName}</td>
                        <td>{editor.outletName}</td>
                        <td>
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
                              "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold",
                              editor.daysSinceLastUpload !== null &&
                                editor.daysSinceLastUpload <= 5
                                ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
                                : "border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200",
                            )}
                          >
                            {formatDaysAgoID(editor.daysSinceLastUpload)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Leaderboard Rajin */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="card p-3 sm:p-4 space-y-3">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Trophy size={17} className="text-amber-500" />
                  Leaderboard Editor Terajin
                </h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  Peringkat berdasarkan jumlah video &amp; konsistensi hari
                  aktif di periode ini.
                </p>
              </div>

              {editorLeaderboard.length === 0 ? (
                <EmptyState
                  title="Belum ada konten di periode ini"
                  description="Belum ada log upload yang dicatat pada rentang tanggal terpilih."
                />
              ) : (
                <div
                  className="overflow-auto rounded-md border"
                  style={{ borderColor: "var(--border)" }}
                >
                  <table className="table">
                    <thead>
                      <tr>
                        <th className="w-12">#</th>
                        <th>Nama Editor</th>
                        <th className="text-right">Konten</th>
                        <th className="text-right">Hari Aktif</th>
                        <th className="text-right">Terakhir</th>
                      </tr>
                    </thead>
                    <tbody>
                      {editorLeaderboard.map((row, idx) => (
                        <tr key={row.editorId}>
                          <td>
                            <span
                              className={cn(
                                "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold",
                                idx === 0
                                  ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                                  : idx === 1
                                    ? "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100"
                                    : idx === 2
                                      ? "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200"
                                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
                              )}
                            >
                              {idx + 1}
                            </span>
                          </td>
                          <td>
                            <div className="font-semibold">
                              {row.editorName}
                              {!row.isActive && (
                                <span className="ml-1.5 badge">Nonaktif</span>
                              )}
                            </div>
                            <div
                              className="text-xs"
                              style={{ color: "var(--muted)" }}
                            >
                              {row.outletName} · {row.accountsContributed} akun
                            </div>
                          </td>
                          <td className="text-right font-bold tabular-nums">
                            {row.uploadsInPeriod.toLocaleString("id-ID")}
                          </td>
                          <td className="text-right tabular-nums">
                            {row.activeDays.toLocaleString("id-ID")} hr
                          </td>
                          <td className="text-right text-xs whitespace-nowrap">
                            {row.lastUploadedAt
                              ? isoToWIBDisplay(row.lastUploadedAt)
                              : "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card p-3 sm:p-4 space-y-3">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Video size={17} />
                  Performa Konten per Outlet
                </h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  Perbandingan total konten &amp; partisipasi anggota tim antar
                  outlet.
                </p>
              </div>

              {outletLeaderboard.length === 0 ? (
                <EmptyState
                  title="Belum ada data outlet"
                  description="Belum ada outlet yang tercatat."
                />
              ) : (
                <div
                  className="overflow-auto rounded-md border"
                  style={{ borderColor: "var(--border)" }}
                >
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Outlet</th>
                        <th>Status</th>
                        <th className="text-right">Konten</th>
                        <th className="text-right">Editor Aktif</th>
                        <th className="text-right">Hari Aktif</th>
                      </tr>
                    </thead>
                    <tbody>
                      {outletLeaderboard.map((row) => (
                        <tr key={row.outletId}>
                          <td>
                            <div className="font-semibold">
                              {row.outletName}
                            </div>
                            <div
                              className="text-xs"
                              style={{ color: "var(--muted)" }}
                            >
                              {row.accountCount} akun ·{" "}
                              {formatDaysAgoID(row.daysSinceLastUpload)}
                            </div>
                          </td>
                          <td>
                            <StatusBadge status={row.status} />
                          </td>
                          <td className="text-right font-bold tabular-nums">
                            {row.uploadsInPeriod.toLocaleString("id-ID")}
                          </td>
                          <td className="text-right tabular-nums">
                            {row.activeEditorsInPeriod}/{row.totalActiveEditors}
                          </td>
                          <td className="text-right tabular-nums">
                            {row.activeDays.toLocaleString("id-ID")} hr
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
