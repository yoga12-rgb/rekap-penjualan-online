"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Filter,
  Image as ImageIcon,
  Loader2,
  Play,
  PlayCircle,
  RefreshCw,
  RotateCw,
  Search,
  X,
} from "lucide-react";
import { Combobox } from "@/components/ui/Combobox";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { isoToWIBDisplay } from "@/lib/date";
import {
  buildTikTokPlayerUrl,
  type TikTokMediaType,
} from "@/lib/tiktokEmbed";
import { cn } from "@/lib/utils";
import {
  getTikTokAccountHref,
  hasActiveTikTokFilter,
  type TikTokAccount,
  type TikTokContentLog,
  type TikTokDatePreset,
  type TikTokEditor,
  type TikTokFilter,
} from "./tiktokData";

type Option = { id: string; name: string };

type EmbedEntry = {
  videoId: string | null;
  mediaType: TikTokMediaType | null;
  status: "loading" | "ready" | "error";
};

const INITIAL_VISIBLE_COUNT = 20;
const VISIBLE_STEP = 20;
const PREFETCH_AHEAD_COUNT = 3;

const PRESETS: Array<{ key: TikTokDatePreset; label: string }> = [
  { key: "today", label: "Hari ini" },
  { key: "7d", label: "7 Hari" },
  { key: "30d", label: "30 Hari" },
  { key: "month", label: "Bulan Ini" },
  { key: "lastMonth", label: "Bulan Lalu" },
];

function useIsLargeDesktop() {
  const [isLarge, setIsLarge] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsLarge(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isLarge;
}

function getEffectiveEmbed(
  log: TikTokContentLog,
  embedMap: Record<string, EmbedEntry>,
): EmbedEntry {
  const cached = embedMap[log.id];
  if (cached) return cached;
  if (log.tiktok_video_id) {
    return {
      videoId: log.tiktok_video_id,
      mediaType: log.tiktok_media_type ?? "video",
      status: "ready",
    };
  }
  return { videoId: null, mediaType: null, status: "loading" };
}

function TikTokPlayerView({
  log,
  entry,
  autoplay,
  positionIndex,
  totalCount,
  compactModal = false,
  onPrev,
  onNext,
  onRetry,
}: {
  log: TikTokContentLog;
  entry: EmbedEntry;
  autoplay: boolean;
  positionIndex: number;
  totalCount: number;
  compactModal?: boolean;
  onPrev: () => void;
  onNext: () => void;
  onRetry: () => void;
}) {
  const hasPrev = positionIndex > 0;
  const hasNext = positionIndex < totalCount - 1;
  const username = log.tiktok_accounts?.username ?? "-";
  const accountHref = log.tiktok_accounts?.username
    ? getTikTokAccountHref(
        log.tiktok_accounts.username,
        log.tiktok_accounts.account_url,
      )
    : null;
  const playerUrl =
    entry.status === "ready" &&
    entry.videoId &&
    entry.mediaType !== "photo"
      ? buildTikTokPlayerUrl(entry.videoId, { autoplay })
      : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <PlayCircle
            size={16}
            className="text-red-600 dark:text-red-400 shrink-0"
            aria-hidden="true"
          />
          <span className="text-sm font-semibold truncate">Player TikTok</span>
          <span className="badge text-[11px] shrink-0 tabular-nums">
            {positionIndex + 1} / {totalCount}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            className="btn-outline h-9 w-9 sm:h-8 sm:w-8 p-0"
            onClick={onPrev}
            disabled={!hasPrev}
            aria-label="Video sebelumnya"
            title="Video sebelumnya"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="btn-outline h-9 w-9 sm:h-8 sm:w-8 p-0"
            onClick={onNext}
            disabled={!hasNext}
            aria-label="Video berikutnya"
            title="Video berikutnya"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div
        className={cn(
          "mx-auto w-full aspect-[9/16] rounded-xl overflow-hidden bg-slate-950 border flex items-center justify-center",
          compactModal
            ? "max-w-[340px] min-h-[360px] max-h-[70dvh]"
            : "max-w-[330px] max-h-[calc(100vh-17rem)]",
        )}
        style={{ borderColor: "var(--border)" }}
      >
        {entry.status === "loading" ? (
          <div className="flex flex-col items-center gap-2 px-4 text-center text-slate-200">
            <Loader2 size={24} className="animate-spin" aria-hidden="true" />
            <span className="text-xs font-medium">
              Menyiapkan video TikTok...
            </span>
          </div>
        ) : entry.status === "ready" && entry.mediaType === "photo" ? (
          <div className="flex flex-col items-center gap-3 px-5 text-center text-slate-200">
            <ImageIcon size={30} className="text-slate-300" aria-hidden="true" />
            <div className="space-y-1">
              <div className="text-sm font-semibold">
                Konten Slideshow Foto
              </div>
              <p className="text-xs text-slate-300">
                Konten ini berupa slideshow foto TikTok yang tidak dapat diputar
                di player video iframe.
              </p>
            </div>
            <a
              href={log.video_url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary h-9 px-3 text-xs"
            >
              Buka di TikTok
              <ExternalLink size={13} />
            </a>
          </div>
        ) : playerUrl ? (
          <iframe
            key={playerUrl}
            src={playerUrl}
            title={`Video TikTok @${username} - ${log.outlets?.name ?? ""}`}
            className="h-full w-full border-0"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <div className="flex flex-col items-center gap-3 px-5 text-center text-slate-200">
            <AlertCircle
              size={28}
              className="text-amber-400"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <div className="text-sm font-semibold">
                Video tidak dapat dimuat
              </div>
              <p className="text-xs text-slate-300">
                Link mungkin sudah dihapus, akun private, atau koneksi ke TikTok
                sedang terkendala.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                className="btn-outline h-9 px-3 text-xs border-slate-600 bg-slate-900 text-slate-100 hover:bg-slate-800"
                onClick={onRetry}
              >
                <RotateCw size={13} />
                Coba Lagi
              </button>
              <a
                href={log.video_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary h-9 px-3 text-xs"
              >
                Buka di TikTok
                <ExternalLink size={13} />
              </a>
            </div>
          </div>
        )}
      </div>

      <div
        className="rounded-lg border p-3 space-y-2 text-xs"
        style={{
          borderColor: "var(--border)",
          backgroundColor: "color-mix(in oklab, var(--bg) 55%, var(--card))",
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="font-bold text-sm truncate">
              {log.outlets?.name ?? "-"}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              {accountHref ? (
                <a
                  href={accountHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-red-700 hover:underline dark:text-red-400"
                >
                  @{username}
                  <ExternalLink size={11} />
                </a>
              ) : (
                <span className="font-semibold">@{username}</span>
              )}
              <span style={{ color: "var(--muted)" }}>
                Editor: {log.tiktok_editors?.name ?? "-"}
              </span>
            </div>
          </div>
          <span
            className="text-[11px] whitespace-nowrap shrink-0"
            style={{ color: "var(--muted)" }}
          >
            {isoToWIBDisplay(log.uploaded_at)} WIB
          </span>
        </div>

        {(log.title || log.note) && (
          <div className="space-y-0.5 pt-1 border-t" style={{ borderColor: "var(--border)" }}>
            {log.title && <div className="font-medium text-xs">{log.title}</div>}
            {log.note && (
              <p className="text-xs break-words" style={{ color: "var(--muted)" }}>
                {log.note}
              </p>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            className="btn-ghost h-8 px-2 text-xs"
            onClick={onRetry}
          >
            <RefreshCw size={12} />
            Muat ulang player
          </button>
          <a
            href={log.video_url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-outline h-8 px-2.5 text-xs"
          >
            Buka di TikTok
            <ExternalLink size={12} />
          </a>
        </div>
      </div>
    </div>
  );
}

export function TikTokRecentTab({
  outlets,
  accounts,
  editors,
  logs,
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
}: {
  outlets: Option[];
  accounts: TikTokAccount[];
  editors: TikTokEditor[];
  logs: TikTokContentLog[];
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
}) {
  const baseId = useId();
  const isLargeDesktop = useIsLargeDesktop();
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [accountFilter, setAccountFilter] = useState("");
  const [editorFilter, setEditorFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_COUNT);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [shouldAutoplay, setShouldAutoplay] = useState(false);
  const [mobilePlayerOpen, setMobilePlayerOpen] = useState(false);
  const [embedMap, setEmbedMap] = useState<Record<string, EmbedEntry>>({});
  const requestedIdsRef = useRef<Set<string>>(new Set());

  const outletOptions = useMemo(
    () => outlets.map((o) => ({ value: o.id, label: o.name })),
    [outlets],
  );

  const accountOptions = useMemo(
    () =>
      accounts
        .filter((a) => !filter.outlet || a.outlet_id === filter.outlet)
        .map((a) => ({
          value: a.id,
          label: `@${a.username}`,
          hint: a.outlets?.name ?? undefined,
        })),
    [accounts, filter.outlet],
  );

  const editorOptions = useMemo(
    () =>
      editors
        .filter((e) => !filter.outlet || e.outlet_id === filter.outlet)
        .map((e) => ({
          value: e.id,
          label: e.name,
          hint: e.outlets?.name ?? undefined,
        })),
    [editors, filter.outlet],
  );

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (accountFilter && log.tiktok_account_id !== accountFilter) return false;
      if (editorFilter && log.editor_id !== editorFilter) return false;
      if (!q) return true;
      const hay = [
        log.title ?? "",
        log.note ?? "",
        log.outlets?.name ?? "",
        log.tiktok_accounts?.username ?? "",
        log.tiktok_accounts?.display_name ?? "",
        log.tiktok_editors?.name ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [logs, accountFilter, editorFilter, searchQuery]);

  const selectedIndex = useMemo(() => {
    if (filteredLogs.length === 0) return -1;
    if (!selectedId) return 0;
    const idx = filteredLogs.findIndex((item) => item.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [filteredLogs, selectedId]);

  const activeLog = selectedIndex >= 0 ? filteredLogs[selectedIndex] : null;
  const visibleLogs = useMemo(
    () => filteredLogs.slice(0, visibleCount),
    [filteredLogs, visibleCount],
  );

  const fetchEmbeds = useCallback(async (logIds: string[]) => {
    if (logIds.length === 0) return;
    setEmbedMap((prev) => {
      const next = { ...prev };
      for (const id of logIds) {
        next[id] = { videoId: null, mediaType: null, status: "loading" };
      }
      return next;
    });

    try {
      const res = await fetch("/api/tiktok/resolve-embed", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ logIds }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = (await res.json()) as {
        results?: Record<
          string,
          { videoId: string | null; mediaType: TikTokMediaType | null }
        >;
      };
      const results = payload.results ?? {};
      setEmbedMap((prev) => {
        const next = { ...prev };
        for (const id of logIds) {
          const item = results[id];
          next[id] = item?.videoId
            ? {
                videoId: item.videoId,
                mediaType: item.mediaType ?? "video",
                status: "ready",
              }
            : { videoId: null, mediaType: null, status: "error" };
        }
        return next;
      });
    } catch {
      setEmbedMap((prev) => {
        const next = { ...prev };
        for (const id of logIds) {
          next[id] = { videoId: null, mediaType: null, status: "error" };
        }
        return next;
      });
    }
  }, []);

  // Prefetch cerdas: resolve video aktif + 2 video berikutnya yang belum ada di DB.
  useEffect(() => {
    if (selectedIndex < 0 || filteredLogs.length === 0) return;
    const candidates = filteredLogs
      .slice(selectedIndex, selectedIndex + PREFETCH_AHEAD_COUNT)
      .filter(
        (item) =>
          !item.tiktok_video_id && !requestedIdsRef.current.has(item.id),
      )
      .map((item) => item.id);
    if (candidates.length === 0) return;

    for (const id of candidates) {
      requestedIdsRef.current.add(id);
    }
    void fetchEmbeds(candidates);
  }, [filteredLogs, selectedIndex, fetchEmbeds]);

  const handleSelectLog = useCallback(
    (logId: string) => {
      setSelectedId(logId);
      setShouldAutoplay(true);
      if (!isLargeDesktop) {
        setMobilePlayerOpen(true);
      }
    },
    [isLargeDesktop],
  );

  const handlePrev = useCallback(() => {
    if (selectedIndex <= 0) return;
    const prev = filteredLogs[selectedIndex - 1];
    if (prev) {
      setSelectedId(prev.id);
      setShouldAutoplay(true);
    }
  }, [filteredLogs, selectedIndex]);

  const handleNext = useCallback(() => {
    if (selectedIndex < 0 || selectedIndex >= filteredLogs.length - 1) return;
    const next = filteredLogs[selectedIndex + 1];
    if (next) {
      setSelectedId(next.id);
      setShouldAutoplay(true);
    }
  }, [filteredLogs, selectedIndex]);

  const handleRetryEmbed = useCallback(
    (logId: string) => {
      requestedIdsRef.current.add(logId);
      void fetchEmbeds([logId]);
    },
    [fetchEmbeds],
  );

  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet;
  const hasServerFilter = hasActiveTikTokFilter(filter);
  const hasLocalFilter = Boolean(accountFilter || editorFilter || searchQuery.trim());
  const activeExtraFilterCount = [
    Boolean(filter.outlet),
    Boolean(accountFilter),
    Boolean(editorFilter),
    Boolean(searchQuery.trim()),
  ].filter(Boolean).length;

  function resetAllFilters() {
    setAccountFilter("");
    setEditorFilter("");
    setSearchQuery("");
    setVisibleCount(INITIAL_VISIBLE_COUNT);
    if (hasServerFilter || hasDraftChanges) {
      onResetFilter();
    }
  }

  const activeEntry = activeLog ? getEffectiveEmbed(activeLog, embedMap) : null;

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="card p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold sm:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--bg)",
                color: "var(--fg)",
              }}
              aria-expanded={mobileFilterOpen}
              onClick={() => setMobileFilterOpen((open) => !open)}
            >
              <Filter size={14} />
              <span>Filter</span>
              {activeExtraFilterCount > 0 && (
                <span className="inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">
                  {activeExtraFilterCount}
                </span>
              )}
              <ChevronDown
                size={14}
                className={cn(
                  "transition-transform duration-150",
                  mobileFilterOpen && "rotate-180",
                )}
              />
            </button>
            <span className="hidden sm:inline-flex sm:items-center sm:gap-2">
              <Filter size={16} /> Filter Recent Update
            </span>
            {filterPending && (
              <span
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "var(--bg)",
                }}
              >
                <Loader2 size={13} className="animate-spin" />
                Memuat
              </span>
            )}
          </div>

          <div
            className={cn(
              "flex flex-wrap gap-2 sm:w-auto",
              !mobileFilterOpen && !hasDraftChanges && "hidden sm:flex",
            )}
          >
            {(hasServerFilter || hasDraftChanges || hasLocalFilter) && (
              <button
                type="button"
                className="btn-ghost h-9 px-3 text-xs sm:text-sm"
                onClick={resetAllFilters}
              >
                <X size={14} />
                Reset
              </button>
            )}
            <button
              type="button"
              className="btn-primary h-9 px-3 text-xs font-semibold shadow-sm sm:text-sm"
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

        {!mobileFilterOpen && (
          <p className="text-xs sm:hidden" style={{ color: "var(--muted)" }}>
            Periode aktif:{" "}
            <strong className="text-[color:var(--fg)]">{filter.from}</strong> s/d{" "}
            <strong className="text-[color:var(--fg)]">{filter.to}</strong>
          </p>
        )}

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {PRESETS.map((preset) => {
            const active = isPresetActive(preset.key);
            return (
              <button
                key={preset.key}
                type="button"
                className={cn(
                  "btn-outline px-2.5 py-1.5 text-xs whitespace-nowrap transition-colors",
                  active &&
                    "border-red-700 bg-red-700 text-white hover:bg-red-800 dark:border-red-500 dark:bg-red-600 dark:text-white dark:hover:bg-red-700",
                )}
                onClick={() => {
                  setVisibleCount(INITIAL_VISIBLE_COUNT);
                  onSelectPreset(preset.key);
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div
          className={cn(
            "space-y-2.5",
            !mobileFilterOpen && "hidden sm:block",
          )}
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            <DateRangePicker
              from={draftFilter.from}
              to={draftFilter.to}
              onFromChange={(val) => onDraftChange("from", val)}
              onToChange={(val) => onDraftChange("to", val)}
            />
            <div>
              <label htmlFor={`${baseId}-outlet`} className="label">
                Outlet
              </label>
              <Combobox
                id={`${baseId}-outlet`}
                options={outletOptions}
                value={draftFilter.outlet}
                onChange={(v) => {
                  onDraftChange("outlet", v);
                  setAccountFilter("");
                  setEditorFilter("");
                }}
                placeholder="Semua Outlet"
                clearable
              />
            </div>
          </div>

          <div
            className="grid grid-cols-1 gap-2.5 pt-2.5 border-t sm:grid-cols-3"
            style={{ borderColor: "var(--border)" }}
          >
            <div>
              <label htmlFor={`${baseId}-account`} className="label">
                Akun TikTok (Instan)
              </label>
              <Combobox
                id={`${baseId}-account`}
                options={accountOptions}
                value={accountFilter}
                onChange={(v) => {
                  setAccountFilter(v);
                  setVisibleCount(INITIAL_VISIBLE_COUNT);
                }}
                placeholder="Semua Akun"
                clearable
              />
            </div>
            <div>
              <label htmlFor={`${baseId}-editor`} className="label">
                Editor (Instan)
              </label>
              <Combobox
                id={`${baseId}-editor`}
                options={editorOptions}
                value={editorFilter}
                onChange={(v) => {
                  setEditorFilter(v);
                  setVisibleCount(INITIAL_VISIBLE_COUNT);
                }}
                placeholder="Semua Editor"
                clearable
              />
            </div>
            <div>
              <label htmlFor={`${baseId}-search`} className="label">
                Cari Judul / Catatan / Akun
              </label>
              <div className="relative">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id={`${baseId}-search`}
                  type="text"
                  className="input pl-9"
                  placeholder="Cari konten..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleCount(INITIAL_VISIBLE_COUNT);
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {filter.rangeWasReversed && (
        <div
          className="card px-3 py-2 flex items-center gap-2 text-xs sm:text-sm"
          style={{ borderColor: "#f59e0b" }}
        >
          <AlertCircle size={16} className="text-amber-600 dark:text-amber-400" />
          <span>
            Tanggal &quot;Dari&quot; lebih besar dari &quot;Sampai&quot;; sistem
            otomatis menukar urutan untuk query.
          </span>
        </div>
      )}

      {loadError ? (
        <ErrorState
          title="Gagal memuat video TikTok"
          message={loadError}
          onRetry={onReload}
        />
      ) : filteredLogs.length === 0 ? (
        <EmptyState
          icon={PlayCircle}
          title="Belum ada konten pada filter ini"
          description="Ubah rentang tanggal atau reset filter untuk melihat update konten TikTok lainnya."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              {(hasServerFilter || hasLocalFilter) && (
                <button
                  type="button"
                  className="btn-outline"
                  onClick={resetAllFilters}
                >
                  Reset Filter
                </button>
              )}
              <button
                type="button"
                className="btn-primary"
                onClick={onGoToLogs}
              >
                Input Konten Baru
              </button>
            </div>
          }
        />
      ) : (
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_390px] lg:items-start gap-4">
          {/* Kolom Kiri: Feed Recent Update */}
          <div className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold">Update Konten Terbaru</h2>
                <span className="badge font-semibold tabular-nums">
                  {filteredLogs.length.toLocaleString("id-ID")} video
                </span>
              </div>
              {activeLog && (
                <span
                  className="text-xs font-medium tabular-nums"
                  style={{ color: "var(--muted)" }}
                >
                  Video {selectedIndex + 1} dari {filteredLogs.length}
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              {visibleLogs.map((log, idx) => {
                const isSelected = activeLog?.id === log.id;
                const username = log.tiktok_accounts?.username ?? "-";
                const entry = getEffectiveEmbed(log, embedMap);

                return (
                  <article
                    key={log.id}
                    className={cn(
                      "card relative flex items-start gap-2 p-2.5 sm:p-3 transition",
                      isSelected
                        ? "border-brand bg-red-50/40 dark:bg-red-950/20"
                        : "hover:bg-[var(--hover)]/40",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectLog(log.id)}
                      aria-pressed={isSelected}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left rounded-md p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
                    >
                      <div
                        className={cn(
                          "mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition",
                          isSelected
                            ? "bg-brand text-white shadow-sm"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
                        )}
                      >
                        {entry.status === "loading" && isSelected ? (
                          <Loader2
                            size={18}
                            className="animate-spin"
                            aria-hidden="true"
                          />
                        ) : entry.mediaType === "photo" ? (
                          <ImageIcon size={18} aria-hidden="true" />
                        ) : (
                          <Play
                            size={18}
                            className={cn(isSelected && "fill-current")}
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm truncate">
                            {log.outlets?.name ?? "-"}
                          </span>
                          <span className="text-xs font-semibold text-red-700 dark:text-red-400">
                            @{username}
                          </span>
                          {isSelected && (
                            <span className="inline-flex items-center rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-white">
                              Sedang Diputar
                            </span>
                          )}
                          {entry.mediaType === "photo" && (
                            <span className="badge text-[10px]">Foto</span>
                          )}
                        </div>

                        <div
                          className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs"
                          style={{ color: "var(--muted)" }}
                        >
                          <span>Editor: {log.tiktok_editors?.name ?? "-"}</span>
                          <span aria-hidden="true">·</span>
                          <span>{isoToWIBDisplay(log.uploaded_at)} WIB</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">#{idx + 1}</span>
                        </div>

                        {(log.title || log.note) && (
                          <div className="pt-0.5 space-y-0.5">
                            {log.title && (
                              <div className="text-xs sm:text-sm font-medium line-clamp-2">
                                {log.title}
                              </div>
                            )}
                            {log.note && (
                              <p
                                className="text-xs line-clamp-2"
                                style={{ color: "var(--muted)" }}
                              >
                                {log.note}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </button>

                    <a
                      href={log.video_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-ghost h-8 shrink-0 px-2 text-xs text-red-700 dark:text-red-400"
                      aria-label={`Buka video @${username} di TikTok`}
                      title="Buka di TikTok"
                    >
                      <span className="hidden sm:inline">TikTok</span>
                      <ExternalLink size={13} />
                    </a>
                  </article>
                );
              })}
            </div>

            {filteredLogs.length > visibleCount && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setVisibleCount((c) => c + VISIBLE_STEP)}
                >
                  Tampilkan lebih banyak (
                  {Math.min(VISIBLE_STEP, filteredLogs.length - visibleCount)})
                </button>
              </div>
            )}
          </div>

          {/* Kolom Kanan Sticky: Hanya di-render di desktop agar maksimal 1 iframe aktif */}
          {isLargeDesktop && activeLog && activeEntry && (
            <aside className="hidden lg:block sticky top-20 card p-3.5">
              <TikTokPlayerView
                log={activeLog}
                entry={activeEntry}
                autoplay={shouldAutoplay}
                positionIndex={selectedIndex}
                totalCount={filteredLogs.length}
                onPrev={handlePrev}
                onNext={handleNext}
                onRetry={() => handleRetryEmbed(activeLog.id)}
              />
            </aside>
          )}
        </div>
      )}

      {/* Modal Player Mobile: Hanya di-render saat < 1024px dan terbuka */}
      {!isLargeDesktop && activeLog && activeEntry && (
        <Modal
          open={mobilePlayerOpen}
          onClose={() => setMobilePlayerOpen(false)}
          title={`@${activeLog.tiktok_accounts?.username ?? "tiktok"} · ${activeLog.outlets?.name ?? "-"}`}
          size="md"
        >
          <TikTokPlayerView
            log={activeLog}
            entry={activeEntry}
            autoplay={shouldAutoplay}
            positionIndex={selectedIndex}
            totalCount={filteredLogs.length}
            compactModal
            onPrev={handlePrev}
            onNext={handleNext}
            onRetry={() => handleRetryEmbed(activeLog.id)}
          />
        </Modal>
      )}
    </div>
  );
}
