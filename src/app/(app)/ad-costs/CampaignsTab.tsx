/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import {
  ArrowRight,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { MerchantBadge } from "@/components/MerchantBadge";
import { toast } from "@/components/Toast";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { formatDateKeyID, isoToWIBDisplay } from "@/lib/date";
import {
  mergeExtractedCampaignIntoForm,
  type ExtractedCampaignDraft,
} from "@/lib/campaignExtract";
import { compressEvidenceImage } from "@/lib/imageCompress";
import { cn } from "@/lib/utils";
import {
  createMerchantCampaign,
  deleteCampaignScreenshot,
  deleteMerchantCampaign,
  updateMerchantCampaign,
  updateMerchantCampaignStatus,
} from "./campaignActions";
import {
  ACTIVE_CAMPAIGN_STATUS_OPTIONS,
  MAX_CAMPAIGN_SCREENSHOTS,
  PLATFORM_OFFER_STATUS_OPTIONS,
  PROMO_CATEGORY_LABELS,
  PROMO_CATEGORY_OPTIONS,
  campaignScreenshotUrl,
  filterCampaigns,
  getDaysRemaining,
  getEffectiveCampaignState,
  summarizeCampaigns,
  type ActiveCampaignStatus,
  type CampaignEntryType,
  type CampaignPrefill,
  type CampaignPromoCategory,
  type CampaignStatus,
  type CampaignStatusFilter,
  type EffectiveCampaignState,
  type MerchantCampaign,
  type MerchantCampaignScreenshot,
  type PlatformOfferStatus,
} from "./campaignData";

type Option = { id: string; name: string };
type Merchant = { id: string; name: string; color: string | null };

type PendingShot = {
  key: string;
  file: File;
  previewUrl: string;
  caption: string;
};

type ExtractSummaryState = {
  filledLabels: string[];
  skippedLabels: string[];
  confidence: "high" | "medium" | "low";
  warning: string | null;
  unmatchedMerchantName: string | null;
};

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function StatusFilterPill({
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
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 sm:h-8 shrink-0 items-center rounded-xl border px-2.5 text-xs font-medium whitespace-nowrap tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
        active
          ? "border-brand bg-brand text-white hover:bg-brand/90"
          : "border-[color:var(--border)] bg-transparent text-[color:var(--fg)] hover:bg-[color:var(--hover)]",
      )}
    >
      {children}
    </button>
  );
}

function CampaignKpiCard({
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
      <div
        className="mt-0.5 text-xs tabular-nums"
        style={{ color: "var(--muted)" }}
      >
        {subtext}
      </div>
    </button>
  );
}

function CampaignStateBadge({
  state,
  entryType,
}: {
  state: EffectiveCampaignState;
  entryType: CampaignEntryType;
}) {
  if (state === "expired_auto") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-red-700 dark:bg-red-950/50 dark:text-red-300">
        <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden />
        {entryType === "active_campaign" ? "Perlu Update" : "Lewat Batas"}
      </span>
    );
  }
  if (state === "ending_soon") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden />
        {entryType === "active_campaign" ? "Segera Berakhir" : "Batas Dekat"}
      </span>
    );
  }
  if (state === "active" || state === "available") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap text-emerald-700 dark:text-emerald-300">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
        {state === "active" ? "Aktif" : "Tersedia"}
      </span>
    );
  }
  if (state === "scheduled") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap text-sky-700 dark:text-sky-300">
        <span className="h-1.5 w-1.5 rounded-full bg-sky-500" aria-hidden />
        Terjadwal
      </span>
    );
  }
  if (state === "paused") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap text-amber-700 dark:text-amber-300">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden />
        Dijeda
      </span>
    );
  }
  if (state === "joined") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap text-emerald-700 dark:text-emerald-300">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
        Sudah Diikuti
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
      style={{ color: "var(--muted)" }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full bg-slate-400 dark:bg-slate-500"
        aria-hidden
      />
      {state === "missed" ? "Terlewat" : "Berakhir"}
    </span>
  );
}

function formatCountdownText(
  daysRemaining: number | null,
  prefix: "Berakhir" | "Batas daftar",
) {
  if (daysRemaining === null) return null;
  if (daysRemaining < 0) {
    return `${prefix} ${Math.abs(daysRemaining)} hari lalu`;
  }
  if (daysRemaining === 0) return `${prefix} hari ini`;
  return `${prefix} ${daysRemaining} hari lagi`;
}

function CampaignCard({
  item,
  role,
  todayWib,
  busy,
  onOpenLightbox,
  onEdit,
  onDelete,
  onQuickStatus,
  onPromoteOffer,
}: {
  item: MerchantCampaign;
  role: "super_admin" | "kasir";
  todayWib: string;
  busy: boolean;
  onOpenLightbox: (shots: MerchantCampaignScreenshot[], startIndex: number, title: string) => void;
  onEdit: (item: MerchantCampaign) => void;
  onDelete: (item: MerchantCampaign) => void;
  onQuickStatus: (item: MerchantCampaign, nextStatus: CampaignStatus) => void;
  onPromoteOffer: (offer: MerchantCampaign) => void;
}) {
  const shots = item.merchant_campaign_screenshots ?? [];
  const effectiveState = getEffectiveCampaignState(item, todayWib);
  const isOffer = item.entry_type === "platform_offer";
  const targetDate = isOffer ? item.offer_deadline : item.end_date;
  const daysRemaining = getDaysRemaining(targetDate, todayWib);
  const countdown = formatCountdownText(
    daysRemaining,
    isOffer ? "Batas daftar" : "Berakhir",
  );
  const shouldShowCountdown =
    countdown &&
    (item.status === "active" || item.status === "available");

  const periodLabel = isOffer
    ? item.offer_deadline
      ? `Batas: ${formatDateKeyID(item.offer_deadline)}`
      : "Batas daftar belum diisi"
    : item.start_date || item.end_date
      ? `${item.start_date ? formatDateKeyID(item.start_date) : "?"} – ${
          item.end_date ? formatDateKeyID(item.end_date) : "Seterusnya"
        }`
      : "Periode belum diisi";

  return (
    <article className="card flex flex-col overflow-hidden">
      {/* Area Screenshot Utama */}
      {shots.length > 0 ? (
        <button
          type="button"
          onClick={() => onOpenLightbox(shots, 0, item.title)}
          className="group relative block aspect-[16/10] w-full overflow-hidden bg-slate-100 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/60 dark:bg-slate-900"
          aria-label={`Lihat screenshot ${item.title} (${shots.length} foto)`}
        >
          <img
            src={campaignScreenshotUrl(shots[0].id)}
            alt={shots[0].caption || `Screenshot ${item.title}`}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
            loading="lazy"
          />
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-white tabular-nums">
            <Camera size={12} aria-hidden />
            {shots.length} foto
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onEdit(item)}
          className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1.5 bg-slate-50/90 text-xs font-medium transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/60 dark:bg-slate-800/45 dark:hover:bg-slate-800/80"
          style={{ color: "var(--muted)" }}
        >
          <ImagePlus size={22} className="opacity-70" aria-hidden />
          <span>Belum ada screenshot — ketuk untuk tambah</span>
        </button>
      )}

      {/* Konten Kartu */}
      <div className="flex flex-1 flex-col gap-2.5 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <MerchantBadge
              name={item.food_merchants?.name ?? "Merchant"}
              color={item.food_merchants?.color ?? null}
            />
            {role === "super_admin" && item.outlets?.name && (
              <span className="badge text-[11px] truncate max-w-[140px]">
                {item.outlets.name}
              </span>
            )}
          </div>
          <CampaignStateBadge
            state={effectiveState}
            entryType={item.entry_type}
          />
        </div>

        <div className="space-y-1">
          <h3 className="text-sm sm:text-base font-bold leading-snug text-slate-950 dark:text-white line-clamp-2">
            {item.title}
          </h3>
          <div
            className="inline-flex items-center gap-1 text-xs font-medium"
            style={{ color: "var(--muted)" }}
          >
            <Tag size={12} aria-hidden />
            <span>{PROMO_CATEGORY_LABELS[item.promo_category]}</span>
          </div>
        </div>

        {item.promo_scheme && (
          <div className="rounded-xl bg-slate-50/90 px-3 py-2 text-xs font-medium text-slate-800 dark:bg-slate-800/45 dark:text-slate-200 line-clamp-3">
            {item.promo_scheme}
          </div>
        )}

        <div className="space-y-1 text-xs tabular-nums">
          <div
            className="flex items-center gap-1.5"
            style={{ color: "var(--muted)" }}
          >
            <Calendar size={13} className="shrink-0" aria-hidden />
            <span className="truncate">{periodLabel}</span>
          </div>
          {shouldShowCountdown && (
            <div
              className={cn(
                "pl-[19px] font-semibold",
                effectiveState === "expired_auto"
                  ? "text-red-600 dark:text-red-400"
                  : effectiveState === "ending_soon"
                    ? "text-amber-700 dark:text-amber-300"
                    : "text-emerald-700 dark:text-emerald-300",
              )}
            >
              {countdown}
            </div>
          )}
        </div>

        {item.notes && (
          <p
            className="text-xs leading-relaxed line-clamp-2"
            style={{ color: "var(--muted)" }}
          >
            {item.notes}
          </p>
        )}

        {shots.length > 1 && (
          <div className="flex items-center gap-1.5 pt-0.5">
            {shots.map((shot, idx) => (
              <button
                key={shot.id}
                type="button"
                onClick={() => onOpenLightbox(shots, idx, item.title)}
                className="h-10 w-10 overflow-hidden rounded-lg bg-slate-100 transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 dark:bg-slate-900"
                aria-label={`Buka screenshot ${idx + 1} dari ${shots.length}`}
              >
                <img
                  src={campaignScreenshotUrl(shot.id)}
                  alt={shot.caption || `Thumbnail ${idx + 1}`}
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              </button>
            ))}
          </div>
        )}

        <div
          className="mt-auto space-y-2 border-t pt-2.5"
          style={{ borderColor: "var(--border)" }}
        >
          <div
            className="text-[11px] tabular-nums"
            style={{ color: "var(--muted)" }}
          >
            Diperbarui {isoToWIBDisplay(item.updated_at)} WIB
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {isOffer ? (
                <>
                  <button
                    type="button"
                    className="btn-primary h-8 px-2.5 text-xs"
                    disabled={busy}
                    onClick={() => onPromoteOffer(item)}
                  >
                    <span>Jadikan Campaign</span>
                    <ArrowRight size={13} aria-hidden />
                  </button>
                  {item.status === "available" && (
                    <button
                      type="button"
                      className="btn-outline h-8 px-2.5 text-xs"
                      disabled={busy}
                      onClick={() => onQuickStatus(item, "joined")}
                    >
                      <CheckCircle2 size={13} aria-hidden />
                      Diikuti
                    </button>
                  )}
                </>
              ) : item.status === "ended" || item.status === "paused" || item.status === "scheduled" ? (
                <button
                  type="button"
                  className="btn-outline h-8 px-2.5 text-xs"
                  disabled={busy}
                  onClick={() => onQuickStatus(item, "active")}
                >
                  Aktifkan
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-outline h-8 px-2.5 text-xs"
                  disabled={busy}
                  onClick={() => onQuickStatus(item, "ended")}
                >
                  Akhiri
                </button>
              )}
            </div>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                className="btn-ghost h-9 w-9 sm:h-8 sm:w-8 p-0"
                aria-label={`Edit ${item.title}`}
                title="Edit"
                onClick={() => onEdit(item)}
              >
                <Pencil size={14} aria-hidden />
              </button>
              <button
                type="button"
                className="btn-ghost h-9 w-9 sm:h-8 sm:w-8 p-0 text-red-600 dark:text-red-400"
                aria-label={`Hapus ${item.title}`}
                title="Hapus"
                onClick={() => onDelete(item)}
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

function CampaignLightboxModal({
  state,
  onClose,
  onChangeIndex,
}: {
  state: {
    shots: MerchantCampaignScreenshot[];
    index: number;
    title: string;
  } | null;
  onClose: () => void;
  onChangeIndex: (nextIndex: number) => void;
}) {
  const shotCount = state?.shots.length ?? 0;
  const currentIndex = state?.index ?? 0;

  useEffect(() => {
    if (shotCount <= 1) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        onChangeIndex((currentIndex - 1 + shotCount) % shotCount);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onChangeIndex((currentIndex + 1) % shotCount);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shotCount, currentIndex, onChangeIndex]);

  if (!state || state.shots.length === 0) return null;
  const current = state.shots[state.index] ?? state.shots[0];
  const src = campaignScreenshotUrl(current.id);
  const canNavigate = state.shots.length > 1;

  return (
    <Modal open title={state.title} size="xl" onClose={onClose}>
      <div className="space-y-3">
        <div className="relative flex min-h-[240px] items-center justify-center overflow-hidden rounded-xl bg-slate-100 p-2 dark:bg-slate-900">
          <img
            src={src}
            alt={current.caption || current.file_name}
            className="max-h-[68vh] w-auto rounded-lg object-contain"
          />
          {canNavigate && (
            <>
              <button
                type="button"
                aria-label="Screenshot sebelumnya"
                onClick={() =>
                  onChangeIndex(
                    (state.index - 1 + state.shots.length) % state.shots.length,
                  )
                }
                className="absolute left-2 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/70 text-white hover:bg-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <ChevronLeft size={18} aria-hidden />
              </button>
              <button
                type="button"
                aria-label="Screenshot berikutnya"
                onClick={() =>
                  onChangeIndex((state.index + 1) % state.shots.length)
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/70 text-white hover:bg-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <ChevronRight size={18} aria-hidden />
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="min-w-0 space-y-0.5">
            {current.caption && (
              <div className="font-semibold text-[color:var(--fg)]">
                {current.caption}
              </div>
            )}
            <div className="tabular-nums" style={{ color: "var(--muted)" }}>
              Foto {state.index + 1} / {state.shots.length} · {current.file_name}{" "}
              · {formatFileSize(current.file_size)}
            </div>
          </div>
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-outline h-8 px-2.5 text-xs shrink-0"
          >
            <ExternalLink size={13} aria-hidden />
            Buka Penuh
          </a>
        </div>
      </div>
    </Modal>
  );
}

export function CampaignsTab({
  mode,
  role,
  outlets,
  merchants,
  campaigns,
  loadError,
  todayWib,
  onReload,
  onCreateNew,
  onEditCampaign,
  onPromoteOffer,
}: {
  mode: "campaigns" | "offers";
  role: "super_admin" | "kasir";
  outlets: Option[];
  merchants: Merchant[];
  campaigns: MerchantCampaign[];
  loadError: string | null;
  todayWib: string;
  onReload: () => void;
  onCreateNew: () => void;
  onEditCampaign: (item: MerchantCampaign) => void;
  onPromoteOffer: (offer: MerchantCampaign) => void;
}) {
  const outletFilterId = useId();
  const merchantFilterId = useId();
  const searchId = useId();
  const [outletFilter, setOutletFilter] = useState("");
  const [merchantFilter, setMerchantFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<CampaignStatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [deleting, setDeleting] = useState<MerchantCampaign | null>(null);
  const [lightbox, setLightbox] = useState<{
    shots: MerchantCampaignScreenshot[];
    index: number;
    title: string;
  } | null>(null);
  const [busy, startTransition] = useTransition();

  const entryType: CampaignEntryType =
    mode === "offers" ? "platform_offer" : "active_campaign";

  const scopedForSummary = useMemo(
    () =>
      campaigns.filter(
        (c) =>
          (!outletFilter || c.outlet_id === outletFilter) &&
          (!merchantFilter || c.food_merchant_id === merchantFilter),
      ),
    [campaigns, outletFilter, merchantFilter],
  );

  const summary = useMemo(
    () => summarizeCampaigns(scopedForSummary, entryType, todayWib),
    [scopedForSummary, entryType, todayWib],
  );

  const filtered = useMemo(
    () =>
      filterCampaigns(
        campaigns,
        {
          outletId: outletFilter,
          merchantId: merchantFilter,
          status: statusFilter,
          query: searchQuery,
        },
        todayWib,
      ),
    [campaigns, outletFilter, merchantFilter, statusFilter, searchQuery, todayWib],
  );

  const hasActiveFilters =
    Boolean(outletFilter) ||
    Boolean(merchantFilter) ||
    statusFilter !== "all" ||
    Boolean(searchQuery.trim());

  function resetFilters() {
    setOutletFilter("");
    setMerchantFilter("");
    setStatusFilter("all");
    setSearchQuery("");
  }

  function handleQuickStatus(item: MerchantCampaign, nextStatus: CampaignStatus) {
    startTransition(async () => {
      const res = await updateMerchantCampaignStatus(item.id, nextStatus);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Status diperbarui", "success");
      onReload();
    });
  }

  function handleConfirmDelete() {
    if (!deleting) return;
    startTransition(async () => {
      const res = await deleteMerchantCampaign(deleting.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        mode === "offers" ? "Penawaran dihapus" : "Campaign dihapus",
        "success",
      );
      setDeleting(null);
      onReload();
    });
  }

  if (loadError) {
    return (
      <ErrorState
        title={
          mode === "offers"
            ? "Data penawaran platform gagal dimuat"
            : "Data campaign merchant gagal dimuat"
        }
        message={loadError}
        onRetry={onReload}
        retryText="Muat ulang"
      />
    );
  }

  const statusPills: Array<{ key: CampaignStatusFilter; label: string }> =
    mode === "offers"
      ? [
          { key: "all", label: "Semua" },
          { key: "available", label: "Tersedia" },
          { key: "ending_soon", label: "Batas Dekat" },
          { key: "expired_auto", label: "Lewat Batas" },
          { key: "joined", label: "Sudah Diikuti" },
          { key: "missed", label: "Terlewat" },
        ]
      : [
          { key: "all", label: "Semua" },
          { key: "active", label: "Aktif" },
          { key: "ending_soon", label: "Segera Berakhir" },
          { key: "expired_auto", label: "Perlu Update" },
          { key: "scheduled", label: "Terjadwal" },
          { key: "paused", label: "Dijeda" },
          { key: "ended", label: "Berakhir" },
        ];

  return (
    <div className="space-y-4">
      {/* KPI Ringkas Interaktif */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {mode === "offers" ? (
          <>
            <CampaignKpiCard
              label="Penawaran Tersedia"
              value={summary.activeOrAvailable.toLocaleString("id-ID")}
              subtext="masih berlaku / bisa diikuti"
              valueClassName="text-emerald-700 dark:text-emerald-400"
              active={statusFilter === "available"}
              onClick={() =>
                setStatusFilter((prev) =>
                  prev === "available" ? "all" : "available",
                )
              }
            />
            <CampaignKpiCard
              label="Batas Dekat"
              value={summary.endingSoon.toLocaleString("id-ID")}
              subtext="deadline ≤ 3 hari lagi"
              valueClassName={
                summary.endingSoon > 0
                  ? "text-amber-700 dark:text-amber-400"
                  : undefined
              }
              active={statusFilter === "ending_soon"}
              onClick={() =>
                setStatusFilter((prev) =>
                  prev === "ending_soon" ? "all" : "ending_soon",
                )
              }
            />
            <CampaignKpiCard
              label="Lewat Batas"
              value={summary.needsUpdate.toLocaleString("id-ID")}
              subtext="perlu ditandai selesai"
              valueClassName={
                summary.needsUpdate > 0
                  ? "text-red-600 dark:text-red-400"
                  : undefined
              }
              active={statusFilter === "expired_auto"}
              onClick={() =>
                setStatusFilter((prev) =>
                  prev === "expired_auto" ? "all" : "expired_auto",
                )
              }
            />
            <CampaignKpiCard
              label="Sudah Diikuti"
              value={summary.joinedOrEnded.toLocaleString("id-ID")}
              subtext={`dari ${summary.total} penawaran`}
              active={statusFilter === "joined"}
              onClick={() =>
                setStatusFilter((prev) => (prev === "joined" ? "all" : "joined"))
              }
            />
          </>
        ) : (
          <>
            <CampaignKpiCard
              label="Campaign Aktif"
              value={summary.activeOrAvailable.toLocaleString("id-ID")}
              subtext="sedang berjalan saat ini"
              valueClassName="text-emerald-700 dark:text-emerald-400"
              active={statusFilter === "active"}
              onClick={() =>
                setStatusFilter((prev) => (prev === "active" ? "all" : "active"))
              }
            />
            <CampaignKpiCard
              label="Segera Berakhir"
              value={summary.endingSoon.toLocaleString("id-ID")}
              subtext="sisa ≤ 3 hari lagi"
              valueClassName={
                summary.endingSoon > 0
                  ? "text-amber-700 dark:text-amber-400"
                  : undefined
              }
              active={statusFilter === "ending_soon"}
              onClick={() =>
                setStatusFilter((prev) =>
                  prev === "ending_soon" ? "all" : "ending_soon",
                )
              }
            />
            <CampaignKpiCard
              label="Perlu Update"
              value={summary.needsUpdate.toLocaleString("id-ID")}
              subtext="sudah lewat tanggal akhir"
              valueClassName={
                summary.needsUpdate > 0
                  ? "text-red-600 dark:text-red-400"
                  : undefined
              }
              active={statusFilter === "expired_auto"}
              onClick={() =>
                setStatusFilter((prev) =>
                  prev === "expired_auto" ? "all" : "expired_auto",
                )
              }
            />
            <CampaignKpiCard
              label={role === "super_admin" ? "Outlet Tercover" : "Total Campaign"}
              value={
                role === "super_admin"
                  ? `${summary.coveredOutlets}/${outlets.length}`
                  : summary.total.toLocaleString("id-ID")
              }
              subtext={
                role === "super_admin"
                  ? "punya campaign aktif"
                  : `${summary.joinedOrEnded} sudah berakhir`
              }
              active={statusFilter === "all"}
              onClick={() => setStatusFilter("all")}
            />
          </>
        )}
      </div>

      {/* Toolbar Filter & Pencarian */}
      <div className="card p-3 sm:p-3.5 space-y-2.5">
        <div className="rounded-xl bg-slate-50/90 p-2.5 sm:p-3 dark:bg-slate-800/45 space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div
              className={cn(
                "relative min-w-0",
                role === "super_admin" ? "lg:col-span-2" : "lg:col-span-3",
              )}
            >
              <label className="sr-only" htmlFor={searchId}>
                Cari campaign atau penawaran
              </label>
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                aria-hidden
              />
              <input
                id={searchId}
                type="search"
                className={cn("input h-9 pl-9", searchQuery && "pr-9")}
                placeholder={
                  mode === "offers"
                    ? "Cari penawaran, skema promo, merchant..."
                    : "Cari campaign, skema promo, merchant..."
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-[var(--hover)] hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  <X size={13} aria-hidden />
                </button>
              )}
            </div>

            {role === "super_admin" && (
              <div className="min-w-0">
                <label className="sr-only" htmlFor={outletFilterId}>
                  Filter Outlet
                </label>
                <select
                  id={outletFilterId}
                  className="input h-9"
                  value={outletFilter}
                  onChange={(e) => setOutletFilter(e.target.value)}
                >
                  <option value="">Semua outlet</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="min-w-0">
              <label className="sr-only" htmlFor={merchantFilterId}>
                Filter Merchant
              </label>
              <select
                id={merchantFilterId}
                className="input h-9"
                value={merchantFilter}
                onChange={(e) => setMerchantFilter(e.target.value)}
              >
                <option value="">Semua merchant</option>
                {merchants.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {statusPills.map((pill) => (
                <StatusFilterPill
                  key={pill.key}
                  active={statusFilter === pill.key}
                  onClick={() => setStatusFilter(pill.key)}
                >
                  {pill.label}
                </StatusFilterPill>
              ))}
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                className="btn-ghost h-8 px-2.5 text-xs"
                onClick={resetFilters}
              >
                <X size={13} aria-hidden />
                Reset Filter
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Daftar Kartu Screenshot-First */}
      {campaigns.length === 0 ? (
        <EmptyState
          icon={mode === "offers" ? Sparkles : Camera}
          title={
            mode === "offers"
              ? "Belum ada penawaran platform"
              : "Belum ada campaign aktif tercatat"
          }
          description={
            mode === "offers"
              ? "Catat penawaran promo dari GoFood, GrabFood, ShopeeFood, atau platform lain beserta screenshot syaratnya."
              : "Tambahkan campaign yang sedang aktif di aplikasi merchant lengkap dengan screenshot buktinya."
          }
          action={
            <button type="button" className="btn-primary" onClick={onCreateNew}>
              <Plus size={15} aria-hidden />
              {mode === "offers" ? "Lapor Penawaran" : "Tambah Campaign"}
            </button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Tidak ada hasil yang cocok"
          description="Ubah kata kunci pencarian atau reset filter untuk melihat data lainnya."
          action={
            <button
              type="button"
              className="btn-outline"
              onClick={resetFilters}
            >
              Reset Filter
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((item) => (
            <CampaignCard
              key={item.id}
              item={item}
              role={role}
              todayWib={todayWib}
              busy={busy}
              onOpenLightbox={(shots, index, title) =>
                setLightbox({ shots, index, title })
              }
              onEdit={onEditCampaign}
              onDelete={setDeleting}
              onQuickStatus={handleQuickStatus}
              onPromoteOffer={onPromoteOffer}
            />
          ))}
        </div>
      )}

      <CampaignLightboxModal
        state={lightbox}
        onClose={() => setLightbox(null)}
        onChangeIndex={(nextIndex) =>
          setLightbox((prev) => (prev ? { ...prev, index: nextIndex } : null))
        }
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleConfirmDelete}
        title={mode === "offers" ? "Hapus Penawaran" : "Hapus Campaign"}
        message={
          <>
            Data <b>&quot;{deleting?.title}&quot;</b> beserta seluruh screenshot
            terkait akan dihapus permanen.
          </>
        }
        busy={busy}
      />
    </div>
  );
}

export function CampaignFormModal({
  open,
  entryType,
  role,
  myOutletId,
  outlets,
  merchants,
  editing,
  prefill,
  todayWib,
  onClose,
  onSaved,
  onScreenshotMutated,
}: {
  open: boolean;
  entryType: CampaignEntryType;
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  merchants: Merchant[];
  editing: MerchantCampaign | null;
  prefill: CampaignPrefill | null;
  todayWib: string;
  onClose: () => void;
  onSaved: (entryType: CampaignEntryType) => void;
  onScreenshotMutated?: () => void;
}) {
  const formId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const extractAbortRef = useRef<AbortController | null>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());

  const initialOutlet =
    role === "kasir"
      ? (myOutletId ?? "")
      : (editing?.outlet_id ?? prefill?.outlet_id ?? outlets[0]?.id ?? "");
  const initialMerchant =
    editing?.food_merchant_id ?? prefill?.food_merchant_id ?? "";
  const initialTitle = editing?.title ?? prefill?.title ?? "";
  const initialCategory: CampaignPromoCategory =
    editing?.promo_category ?? prefill?.promo_category ?? "discount";
  const initialScheme = editing?.promo_scheme ?? prefill?.promo_scheme ?? "";
  const initialStartDate =
    entryType === "active_campaign"
      ? (editing?.start_date ?? todayWib)
      : "";
  const initialEndDate =
    entryType === "active_campaign" ? (editing?.end_date ?? "") : "";
  const initialDeadline =
    entryType === "platform_offer" ? (editing?.offer_deadline ?? "") : "";
  const initialStatus: CampaignStatus =
    editing?.status ??
    (entryType === "platform_offer" ? "available" : "active");
  const initialNotes = editing?.notes ?? prefill?.notes ?? "";

  const [outletId, setOutletId] = useState(initialOutlet);
  const [merchantId, setMerchantId] = useState(initialMerchant);
  const [title, setTitle] = useState(initialTitle);
  const [promoCategory, setPromoCategory] =
    useState<CampaignPromoCategory>(initialCategory);
  const [promoScheme, setPromoScheme] = useState(initialScheme);
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [offerDeadline, setOfferDeadline] = useState(initialDeadline);
  const [status, setStatus] = useState<CampaignStatus>(initialStatus);
  const [notes, setNotes] = useState(initialNotes);

  const [existingShots, setExistingShots] = useState<
    MerchantCampaignScreenshot[]
  >(() => editing?.merchant_campaign_screenshots ?? []);
  const [newShots, setNewShots] = useState<PendingShot[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [lastExtracted, setLastExtracted] =
    useState<ExtractedCampaignDraft | null>(null);
  const [extractSummary, setExtractSummary] =
    useState<ExtractSummaryState | null>(null);
  const [categoryTouched, setCategoryTouched] = useState(() =>
    Boolean(editing || prefill),
  );
  const [startDateTouched, setStartDateTouched] = useState(() =>
    Boolean(editing),
  );
  const [saving, setSaving] = useState(false);
  const [deletingShot, setDeletingShot] =
    useState<MerchantCampaignScreenshot | null>(null);
  const [deletingShotBusy, setDeletingShotBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const totalShots = existingShots.length + newShots.length;
  const isOffer = entryType === "platform_offer";
  const isDirty =
    outletId !== initialOutlet ||
    merchantId !== initialMerchant ||
    title !== initialTitle ||
    promoCategory !== initialCategory ||
    promoScheme !== initialScheme ||
    startDate !== initialStartDate ||
    endDate !== initialEndDate ||
    offerDeadline !== initialDeadline ||
    status !== initialStatus ||
    notes !== initialNotes ||
    newShots.length > 0;

  const formSnapshotRef = useRef({
    merchantId: initialMerchant,
    title: initialTitle,
    promoCategory: initialCategory,
    promoScheme: initialScheme,
    startDate: initialStartDate,
    endDate: initialEndDate,
    offerDeadline: initialDeadline,
    notes: initialNotes,
    categoryTouched: Boolean(editing || prefill),
    startDateTouched: Boolean(editing),
  });

  useEffect(() => {
    formSnapshotRef.current = {
      merchantId,
      title,
      promoCategory,
      promoScheme,
      startDate,
      endDate,
      offerDeadline,
      notes,
      categoryTouched,
      startDateTouched,
    };
  }, [
    merchantId,
    title,
    promoCategory,
    promoScheme,
    startDate,
    endDate,
    offerDeadline,
    notes,
    categoryTouched,
    startDateTouched,
  ]);

  useEffect(() => {
    const previewUrls = previewUrlsRef.current;
    return () => {
      extractAbortRef.current?.abort();
      for (const url of previewUrls) URL.revokeObjectURL(url);
      previewUrls.clear();
    };
  }, []);

  function requestClose() {
    if (saving || compressing || extracting) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }

  function applyExtracted(
    draft: ExtractedCampaignDraft,
    overwriteExisting: boolean,
  ) {
    const snap = formSnapshotRef.current;
    const { next, filledLabels, skippedLabels } =
      mergeExtractedCampaignIntoForm({
        current: {
          merchantId: snap.merchantId,
          title: snap.title,
          promoCategory: snap.promoCategory,
          promoScheme: snap.promoScheme,
          startDate: snap.startDate,
          endDate: snap.endDate,
          offerDeadline: snap.offerDeadline,
          notes: snap.notes,
        },
        touched: {
          promoCategory: snap.categoryTouched,
          startDate: snap.startDateTouched,
        },
        extracted: draft,
        entryType,
        overwriteExisting,
      });

    setMerchantId(next.merchantId);
    setTitle(next.title);
    setPromoCategory(next.promoCategory);
    setPromoScheme(next.promoScheme);
    setStartDate(next.startDate);
    setEndDate(next.endDate);
    setOfferDeadline(next.offerDeadline);
    setNotes(next.notes);

    setExtractSummary({
      filledLabels,
      skippedLabels,
      confidence: draft.confidence,
      warning: draft.warning,
      unmatchedMerchantName:
        !draft.merchant_id && draft.merchant_name_detected
          ? draft.merchant_name_detected
          : null,
    });

    if (filledLabels.length > 0) {
      toast(
        `${filledLabels.length} field diisi otomatis — cek kembali sebelum simpan`,
        "success",
      );
    } else if (skippedLabels.length > 0) {
      toast("Field yang sudah diisi dipertahankan", "info");
    } else {
      toast(
        "Belum ada detail promo yang terbaca jelas dari screenshot",
        "info",
      );
    }
  }

  async function handleExtractFromScreenshots() {
    if (totalShots === 0 || extracting || compressing || saving) return;

    extractAbortRef.current?.abort();
    const controller = new AbortController();
    extractAbortRef.current = controller;

    setExtracting(true);
    try {
      const fd = new FormData();
      fd.set("entry_type", entryType);
      for (const shot of newShots) {
        fd.append("files", shot.file);
      }
      for (const shot of existingShots) {
        fd.append("existing_screenshot_ids", shot.id);
      }

      const res = await fetch("/api/campaigns/extract", {
        method: "POST",
        body: fd,
        signal: controller.signal,
      });

      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        extracted?: ExtractedCampaignDraft;
      };

      if (!res.ok) {
        toast(
          body?.error ?? "Gagal membaca screenshot secara otomatis",
          "error",
        );
        return;
      }

      if (!body?.extracted) {
        toast("Hasil baca screenshot kosong. Silakan isi form secara manual.", "error");
        return;
      }

      setLastExtracted(body.extracted);
      applyExtracted(body.extracted, false);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") return;
      toast(
        "Gagal membaca screenshot. Periksa koneksi lalu coba lagi.",
        "error",
      );
    } finally {
      if (extractAbortRef.current === controller) {
        extractAbortRef.current = null;
        setExtracting(false);
      }
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!picked.length) return;

    const remaining = MAX_CAMPAIGN_SCREENSHOTS - totalShots;
    if (remaining <= 0) {
      toast(
        `Maksimal ${MAX_CAMPAIGN_SCREENSHOTS} screenshot per item`,
        "error",
      );
      return;
    }

    setCompressing(true);
    try {
      const added: PendingShot[] = [];
      for (const rawFile of picked.slice(0, remaining)) {
        try {
          const compressed = await compressEvidenceImage(rawFile);
          const previewUrl = URL.createObjectURL(compressed);
          previewUrlsRef.current.add(previewUrl);
          added.push({
            key: `shot-${crypto.randomUUID()}`,
            file: compressed,
            previewUrl,
            caption: "",
          });
        } catch (err: unknown) {
          toast(
            err instanceof Error ? err.message : "Gagal memproses screenshot",
            "error",
          );
        }
      }
      if (added.length > 0) {
        setNewShots((prev) => [...prev, ...added]);
        setLastExtracted(null);
        setExtractSummary(null);
      }
    } finally {
      setCompressing(false);
    }
  }

  function removePendingShot(key: string) {
    setNewShots((prev) => {
      const target = prev.find((s) => s.key === key);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((s) => s.key !== key);
    });
    setLastExtracted(null);
    setExtractSummary(null);
  }

  async function handleConfirmDeleteExistingShot() {
    if (!deletingShot) return;
    setDeletingShotBusy(true);
    try {
      const res = await deleteCampaignScreenshot(deletingShot.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      setExistingShots((prev) => prev.filter((s) => s.id !== deletingShot.id));
      setLastExtracted(null);
      setExtractSummary(null);
      onScreenshotMutated?.();
      toast("Screenshot dihapus", "success");
      setDeletingShot(null);
    } finally {
      setDeletingShotBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (extracting) return;
    if (!outletId) {
      toast("Outlet wajib dipilih", "error");
      return;
    }
    if (!merchantId) {
      toast("Merchant wajib dipilih", "error");
      return;
    }
    if (title.trim().length < 2) {
      toast("Judul minimal 2 karakter", "error");
      return;
    }
    if (!isOffer && startDate && endDate && startDate > endDate) {
      toast(
        "Tanggal mulai tidak boleh lebih besar dari tanggal berakhir",
        "error",
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        outlet_id: outletId,
        food_merchant_id: merchantId,
        entry_type: entryType,
        title: title.trim(),
        promo_category: promoCategory,
        promo_scheme: promoScheme.trim() || null,
        start_date: isOffer ? null : startDate || null,
        end_date: isOffer ? null : endDate || null,
        offer_deadline: isOffer ? offerDeadline || null : null,
        status,
        notes: notes.trim() || null,
      };

      const res = editing
        ? await updateMerchantCampaign(editing.id, payload)
        : await createMerchantCampaign(payload);

      if (res?.error) {
        toast(res.error, "error");
        return;
      }

      const createdId =
        "id" in res && typeof res.id === "string" ? res.id : undefined;
      const targetId = editing?.id ?? createdId;
      if (targetId && newShots.length > 0) {
        const fd = new FormData();
        fd.set("campaign_id", targetId);
        for (const shot of newShots) {
          fd.append("files", shot.file);
          fd.append("captions", shot.caption.trim());
        }
        const uploadRes = await fetch("/api/campaigns/screenshots", {
          method: "POST",
          body: fd,
        });
        if (!uploadRes.ok) {
          const errBody = await uploadRes.json().catch(() => ({}));
          toast(
            errBody?.error ??
              "Data tersimpan, namun screenshot gagal diunggah",
            "error",
          );
          onSaved(entryType);
          return;
        }
      }

      toast(
        editing
          ? isOffer
            ? "Penawaran diperbarui"
            : "Campaign diperbarui"
          : isOffer
            ? "Penawaran platform disimpan"
            : "Campaign aktif disimpan",
        "success",
      );
      onSaved(entryType);
    } finally {
      setSaving(false);
    }
  }

  const modalTitle = editing
    ? isOffer
      ? "Edit Penawaran Platform"
      : "Edit Campaign Aktif"
    : prefill
      ? "Aktifkan Jadi Campaign"
      : isOffer
        ? "Lapor Penawaran Platform"
        : "Tambah Campaign Aktif";

  const statusOptions = isOffer
    ? PLATFORM_OFFER_STATUS_OPTIONS
    : ACTIVE_CAMPAIGN_STATUS_OPTIONS;

  return (
    <>
      <Modal open={open} onClose={requestClose} title={modalTitle} size="lg">
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {prefill && !editing && (
            <div className="rounded-xl bg-sky-50/90 px-3 py-2 text-xs text-sky-900 dark:bg-sky-950/35 dark:text-sky-200">
              Data disalin dari penawaran platform. Lengkapi tanggal periode dan
              upload screenshot bukti aktif di aplikasi merchant.
            </div>
          )}

          {/* Upload Screenshot & Baca Otomatis */}
          <div
            className="space-y-2.5 border-b pb-3.5"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="label">Bukti Screenshot (opsional)</span>
                <p className="text-xs" style={{ color: "var(--muted)" }}>
                  Maksimal {MAX_CAMPAIGN_SCREENSHOTS} gambar (JPG/PNG/WebP),
                  otomatis dikompres. Setelah memilih foto, tekan &quot;Baca
                  Otomatis&quot; untuk mengisi form.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={handleFileChange}
              />
              <div className="flex flex-wrap items-center gap-2">
                {totalShots > 0 && (
                  <button
                    type="button"
                    className="btn-outline h-9 px-3 text-xs border-brand/40 text-brand hover:bg-red-50 dark:border-red-500/40 dark:text-red-400 dark:hover:bg-red-950/30"
                    disabled={extracting || compressing || saving}
                    onClick={handleExtractFromScreenshots}
                  >
                    {extracting ? (
                      <>
                        <Loader2
                          size={14}
                          className="motion-safe:animate-spin"
                          aria-hidden
                        />
                        Membaca...
                      </>
                    ) : (
                      <>
                        <Sparkles size={14} aria-hidden />
                        {lastExtracted ? "Baca Ulang" : "Baca Otomatis"}
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-outline h-9 px-3 text-xs"
                  disabled={
                    compressing ||
                    extracting ||
                    totalShots >= MAX_CAMPAIGN_SCREENSHOTS
                  }
                  onClick={() => fileInputRef.current?.click()}
                >
                  {compressing ? (
                    <>
                      <Loader2
                        size={14}
                        className="motion-safe:animate-spin"
                        aria-hidden
                      />
                      Mengompres...
                    </>
                  ) : (
                    <>
                      <Camera size={14} aria-hidden />
                      Tambah Screenshot ({totalShots}/{MAX_CAMPAIGN_SCREENSHOTS})
                    </>
                  )}
                </button>
              </div>
            </div>

            {(existingShots.length > 0 || newShots.length > 0) && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {existingShots.map((shot, idx) => (
                  <div
                    key={shot.id}
                    className="rounded-xl bg-slate-50/90 overflow-hidden dark:bg-slate-800/45"
                  >
                    <div className="relative h-28 bg-slate-100 dark:bg-slate-900">
                      <img
                        src={campaignScreenshotUrl(shot.id)}
                        alt={shot.caption || shot.file_name}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        aria-label={`Hapus screenshot ${idx + 1}`}
                        disabled={extracting}
                        onClick={() => setDeletingShot(shot)}
                        className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-950/75 text-white hover:bg-slate-950 disabled:opacity-50"
                      >
                        <X size={13} aria-hidden />
                      </button>
                      <span className="absolute bottom-1.5 left-1.5 rounded-lg bg-slate-950/70 px-1.5 py-0.5 text-[10px] font-medium text-white tabular-nums">
                        {formatFileSize(shot.file_size)}
                      </span>
                    </div>
                    <div
                      className="px-2 py-1.5 text-[11px] truncate"
                      style={{ color: "var(--muted)" }}
                    >
                      {shot.caption || shot.file_name}
                    </div>
                  </div>
                ))}

                {newShots.map((shot, idx) => (
                  <div
                    key={shot.key}
                    className="rounded-xl bg-slate-50/90 overflow-hidden dark:bg-slate-800/45"
                  >
                    <div className="relative h-28 bg-slate-100 dark:bg-slate-900">
                      <img
                        src={shot.previewUrl}
                        alt={`Screenshot baru ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        aria-label={`Hapus screenshot baru ${idx + 1}`}
                        disabled={extracting}
                        onClick={() => removePendingShot(shot.key)}
                        className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-950/75 text-white hover:bg-slate-950 disabled:opacity-50"
                      >
                        <X size={13} aria-hidden />
                      </button>
                      <span className="absolute bottom-1.5 left-1.5 rounded-lg bg-slate-950/70 px-1.5 py-0.5 text-[10px] font-medium text-white tabular-nums">
                        {formatFileSize(shot.file.size)}
                      </span>
                    </div>
                    <div className="p-2">
                      <label
                        className="sr-only"
                        htmlFor={`${formId}-cap-${shot.key}`}
                      >
                        Keterangan screenshot {idx + 1}
                      </label>
                      <input
                        id={`${formId}-cap-${shot.key}`}
                        type="text"
                        className="input h-8 text-xs"
                        maxLength={200}
                        placeholder="Caption (opsional)"
                        value={shot.caption}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewShots((prev) =>
                            prev.map((s) =>
                              s.key === shot.key ? { ...s, caption: val } : s,
                            ),
                          );
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {extractSummary && (
              <div
                className={cn(
                  "rounded-xl px-3 py-2.5 text-xs space-y-1.5",
                  extractSummary.confidence === "low" ||
                    Boolean(extractSummary.warning)
                    ? "bg-amber-50/90 text-amber-900 dark:bg-amber-950/35 dark:text-amber-200"
                    : "bg-emerald-50/90 text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 font-semibold">
                    <span
                      className={cn(
                        "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                        extractSummary.confidence === "low" ||
                          Boolean(extractSummary.warning)
                          ? "bg-amber-500"
                          : "bg-emerald-500",
                      )}
                      aria-hidden
                    />
                    <span>
                      Hasil baca otomatis — mohon cek kembali sebelum simpan.
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Tutup ringkasan baca otomatis"
                    onClick={() => setExtractSummary(null)}
                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
                  >
                    <X size={12} aria-hidden />
                  </button>
                </div>

                <div className="pl-3.5 space-y-1">
                  {extractSummary.filledLabels.length > 0 ? (
                    <p>
                      Terisi otomatis: {extractSummary.filledLabels.join(", ")}.
                    </p>
                  ) : extractSummary.skippedLabels.length === 0 ? (
                    <p>
                      Tidak ada field baru yang terbaca jelas — silakan isi
                      manual.
                    </p>
                  ) : null}

                  {extractSummary.unmatchedMerchantName && (
                    <p>
                      Merchant &quot;{extractSummary.unmatchedMerchantName}&quot;
                      belum cocok di daftar — silakan pilih manual.
                    </p>
                  )}

                  {extractSummary.warning && <p>{extractSummary.warning}</p>}

                  {extractSummary.skippedLabels.length > 0 && lastExtracted && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>
                        Dipertahankan: {extractSummary.skippedLabels.join(", ")}.
                      </span>
                      <button
                        type="button"
                        onClick={() => applyExtracted(lastExtracted, true)}
                        className="font-semibold underline underline-offset-2 hover:opacity-80"
                      >
                        Timpa dengan hasil baca
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <fieldset
            disabled={extracting || saving}
            className="space-y-3.5 disabled:opacity-75"
          >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="label mb-1 block" htmlFor={`${formId}-outlet`}>
                Outlet
              </label>
              {role === "kasir" ? (
                <input
                  id={`${formId}-outlet`}
                  className="input"
                  disabled
                  value={
                    outlets.find((o) => o.id === myOutletId)?.name ??
                    "(belum diassign)"
                  }
                />
              ) : (
                <select
                  id={`${formId}-outlet`}
                  className="input"
                  value={outletId}
                  onChange={(e) => setOutletId(e.target.value)}
                  required
                >
                  <option value="">-- pilih outlet --</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="min-w-0">
              <label className="label mb-1 block" htmlFor={`${formId}-merchant`}>
                Merchant
              </label>
              <select
                id={`${formId}-merchant`}
                className="input"
                value={merchantId}
                onChange={(e) => setMerchantId(e.target.value)}
                required
              >
                <option value="">-- pilih merchant --</option>
                {merchants.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label mb-1 block" htmlFor={`${formId}-title`}>
              {isOffer ? "Judul Penawaran" : "Judul Campaign"}
            </label>
            <input
              id={`${formId}-title`}
              type="text"
              className="input"
              maxLength={160}
              placeholder={
                isOffer
                  ? "Contoh: Undangan Flash Sale Akhir Tahun GoFood"
                  : "Contoh: Diskon Menu Spesial 30% GoFood"
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="label mb-1 block" htmlFor={`${formId}-cat`}>
                Kategori Promo
              </label>
              <select
                id={`${formId}-cat`}
                className="input"
                value={promoCategory}
                onChange={(e) => {
                  setCategoryTouched(true);
                  setPromoCategory(e.target.value as CampaignPromoCategory);
                }}
              >
                {PROMO_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label className="label mb-1 block" htmlFor={`${formId}-status`}>
                Status
              </label>
              <select
                id={`${formId}-status`}
                className="input"
                value={status}
                onChange={(e) =>
                  setStatus(
                    e.target.value as ActiveCampaignStatus | PlatformOfferStatus,
                  )
                }
              >
                {statusOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label mb-1 block" htmlFor={`${formId}-scheme`}>
              Ringkasan Skema / Subsidi (opsional)
            </label>
            <input
              id={`${formId}-scheme`}
              type="text"
              className="input"
              maxLength={300}
              placeholder="Contoh: Diskon 30% maks 15rb · subsidi platform 50%"
              value={promoScheme}
              onChange={(e) => setPromoScheme(e.target.value)}
            />
          </div>

          {isOffer ? (
            <div className="min-w-0 sm:w-1/2">
              <label className="label mb-1 block" htmlFor={`${formId}-deadline`}>
                Batas Waktu Daftar (opsional)
              </label>
              <input
                id={`${formId}-deadline`}
                type="date"
                className="input"
                value={offerDeadline}
                onChange={(e) => setOfferDeadline(e.target.value)}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label className="label mb-1 block" htmlFor={`${formId}-start`}>
                  Tanggal Mulai (opsional)
                </label>
                <input
                  id={`${formId}-start`}
                  type="date"
                  className="input"
                  value={startDate}
                  onChange={(e) => {
                    setStartDateTouched(true);
                    setStartDate(e.target.value);
                  }}
                />
              </div>
              <div className="min-w-0">
                <label className="label mb-1 block" htmlFor={`${formId}-end`}>
                  Tanggal Berakhir (opsional)
                </label>
                <input
                  id={`${formId}-end`}
                  type="date"
                  className="input"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>
          )}

          <div>
            <label className="label mb-1 block" htmlFor={`${formId}-notes`}>
              Catatan (opsional)
            </label>
            <textarea
              id={`${formId}-notes`}
              className="input min-h-20"
              maxLength={1000}
              placeholder="Catatan syarat, minimum pembelian, atau jam tayang promo..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          </fieldset>

          <div
            className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              className="btn-outline"
              onClick={requestClose}
              disabled={saving || compressing || extracting}
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={saving || compressing || extracting}
            >
              {saving ? (
                <>
                  <Loader2
                    size={15}
                    className="motion-safe:animate-spin"
                    aria-hidden
                  />
                  Menyimpan...
                </>
              ) : (
                "Simpan"
              )}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmDiscard}
        title="Buang perubahan?"
        message="Perubahan pada form campaign/penawaran ini belum disimpan."
        confirmText="Ya, buang"
        cancelText="Kembali edit"
        danger
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingShot)}
        title="Hapus Screenshot?"
        message="Screenshot ini akan dihapus permanen."
        confirmText="Hapus"
        danger
        busy={deletingShotBusy}
        onClose={() => setDeletingShot(null)}
        onConfirm={handleConfirmDeleteExistingShot}
      />
    </>
  );
}
