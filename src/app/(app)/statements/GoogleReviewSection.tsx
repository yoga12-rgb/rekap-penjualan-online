"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  MapPin,
  Search,
  Star,
} from "lucide-react";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay } from "@/lib/date";
import {
  MAX_GOOGLE_REVIEW_COMMENT_LENGTH,
  MAX_GOOGLE_REVIEW_NAME_LENGTH,
  MAX_GOOGLE_REVIEW_URL_LENGTH,
  isAllowedGoogleReviewUrl,
  validateGoogleReviewUrl,
  type GoogleReviewSnapshot,
} from "@/lib/googleReview";
import { cn } from "@/lib/utils";
import { formatLongDateID } from "./statementData";

export type GoogleReviewDuplicate = {
  statementNumber: string;
  statementDate: string;
};

function sourceBadgeLabel(source: GoogleReviewSnapshot["source"]): string {
  switch (source) {
    case "auto":
      return "Snapshot Otomatis";
    case "hybrid":
      return "Snapshot + Dilengkapi Kasir";
    case "manual":
    default:
      return "Input Manual Kasir";
  }
}

export function GoogleReviewCard({
  url,
  snapshot,
  compact = false,
}: {
  url: string;
  snapshot?: GoogleReviewSnapshot | null;
  compact?: boolean;
}) {
  const safeHref = isAllowedGoogleReviewUrl(url) ? url : null;
  const rating =
    snapshot?.rating && snapshot.rating >= 1 && snapshot.rating <= 5
      ? Math.round(snapshot.rating)
      : null;
  const hasDisplayableSnapshot = Boolean(
    snapshot && (snapshot.reviewer_name || rating !== null || snapshot.comment),
  );

  return (
    <div
      className={cn(
        "rounded-lg border space-y-2.5",
        compact ? "p-2.5 text-xs" : "p-3.5 text-sm",
        "border-blue-200 bg-blue-50/60 dark:border-blue-900/60 dark:bg-blue-950/25",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800 dark:text-blue-300">
              <MapPin size={13} aria-hidden />
              Ulasan Google Maps
            </span>
            {snapshot && hasDisplayableSnapshot && (
              <span className="rounded-full border border-blue-200 bg-white px-2 py-0.5 text-[10px] font-medium text-blue-700 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300">
                {sourceBadgeLabel(snapshot.source)}
              </span>
            )}
          </div>
          {snapshot?.place_name && (
            <div className="text-xs truncate" style={{ color: "var(--muted)" }}>
              {snapshot.place_name}
            </div>
          )}
        </div>

        {safeHref && (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-outline h-8 px-2.5 text-xs bg-white dark:bg-slate-900 shrink-0"
          >
            <ExternalLink size={13} aria-hidden />
            Buka di Google Maps
          </a>
        )}
      </div>

      {(snapshot?.reviewer_name || rating !== null) && (
        <div className="flex flex-wrap items-center gap-2">
          {snapshot?.reviewer_name && (
            <span className="font-semibold text-[color:var(--fg)]">
              {snapshot.reviewer_name}
            </span>
          )}
          {rating !== null && (
            <span
              className="inline-flex items-center gap-0.5"
              aria-label={`Rating ${rating} dari 5 bintang`}
            >
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  size={13}
                  className={
                    star <= rating
                      ? "fill-amber-400 text-amber-500"
                      : "text-slate-300 dark:text-slate-600"
                  }
                  aria-hidden
                />
              ))}
              <span className="ml-1 text-xs font-medium tabular-nums">
                {rating}/5
              </span>
            </span>
          )}
        </div>
      )}

      {snapshot?.comment ? (
        <blockquote
          className="rounded-md border bg-white/90 p-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap dark:bg-slate-900/70"
          style={{ borderColor: "var(--border)" }}
        >
          &ldquo;{snapshot.comment}&rdquo;
        </blockquote>
      ) : (
        <p className="text-xs italic" style={{ color: "var(--muted)" }}>
          Belum ada teks komentar tersimpan. Gunakan tombol &ldquo;Buka di Google
          Maps&rdquo; untuk memeriksa ulasan langsung.
        </p>
      )}

      {snapshot?.fetched_at && !compact && (
        <div className="text-[11px]" style={{ color: "var(--muted)" }}>
          Snapshot tercatat: {isoToWIBDisplay(snapshot.fetched_at)} WIB
        </div>
      )}
    </div>
  );
}

export function GoogleReviewInputSection({
  idPrefix,
  url,
  snapshot,
  excludeStatementId,
  onUrlChange,
  onSnapshotChange,
  onDuplicateChange,
}: {
  idPrefix: string;
  url: string;
  snapshot: GoogleReviewSnapshot | null;
  excludeStatementId?: string;
  onUrlChange: (nextUrl: string) => void;
  onSnapshotChange: (nextSnapshot: GoogleReviewSnapshot | null) => void;
  onDuplicateChange: (dup: GoogleReviewDuplicate | null) => void;
}) {
  const [fetching, setFetching] = useState(false);
  const [previewNote, setPreviewNote] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<GoogleReviewDuplicate | null>(null);
  const [hasAutoFetched, setHasAutoFetched] = useState(
    snapshot?.source === "auto" || snapshot?.source === "hybrid",
  );

  function updateDuplicate(next: GoogleReviewDuplicate | null) {
    setDuplicate(next);
    onDuplicateChange(next);
  }

  function updateSnapshotField(patch: Partial<GoogleReviewSnapshot>) {
    const nextSource: GoogleReviewSnapshot["source"] = hasAutoFetched
      ? "hybrid"
      : "manual";
    const merged: GoogleReviewSnapshot = {
      reviewer_name: snapshot?.reviewer_name ?? null,
      rating: snapshot?.rating ?? null,
      comment: snapshot?.comment ?? null,
      place_name: snapshot?.place_name ?? null,
      resolved_url: snapshot?.resolved_url ?? null,
      fetched_at: snapshot?.fetched_at ?? new Date().toISOString(),
      ...patch,
      source: nextSource,
    };
    if (
      !merged.reviewer_name?.trim() &&
      !merged.comment?.trim() &&
      merged.rating === null &&
      !merged.place_name?.trim() &&
      !merged.resolved_url
    ) {
      onSnapshotChange(null);
      return;
    }
    onSnapshotChange(merged);
  }

  async function fetchPreview(rawUrl: string) {
    const validated = validateGoogleReviewUrl(rawUrl);
    if (!validated.valid) {
      toast(validated.error, "error");
      return;
    }

    setFetching(true);
    setPreviewNote(null);
    updateDuplicate(null);
    try {
      const res = await fetch("/api/product-statements/google-review-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: validated.value,
          ...(excludeStatementId ? { excludeStatementId } : {}),
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        toast(
          (payload && typeof payload.error === "string" && payload.error) ||
            "Gagal memeriksa link Google Review",
          "error",
        );
        return;
      }

      if (payload?.duplicate) {
        updateDuplicate({
          statementNumber: String(payload.duplicate.statementNumber),
          statementDate: String(payload.duplicate.statementDate),
        });
      }

      const fetchedSnap = payload?.snapshot as GoogleReviewSnapshot | undefined;
      if (fetchedSnap) {
        const autoHasData = Boolean(
          fetchedSnap.reviewer_name ||
            fetchedSnap.rating !== null ||
            fetchedSnap.comment ||
            fetchedSnap.place_name,
        );
        if (autoHasData) {
          setHasAutoFetched(true);
        }
        onSnapshotChange({
          reviewer_name: fetchedSnap.reviewer_name ?? snapshot?.reviewer_name ?? null,
          rating: fetchedSnap.rating ?? snapshot?.rating ?? null,
          comment: fetchedSnap.comment ?? snapshot?.comment ?? null,
          place_name: fetchedSnap.place_name ?? snapshot?.place_name ?? null,
          resolved_url: fetchedSnap.resolved_url ?? null,
          fetched_at: fetchedSnap.fetched_at ?? new Date().toISOString(),
          source: autoHasData
            ? snapshot?.comment && !fetchedSnap.comment
              ? "hybrid"
              : "auto"
            : "manual",
        });
      }

      if (payload?.partial && typeof payload.message === "string") {
        setPreviewNote(payload.message);
      } else if (!payload?.duplicate) {
        toast("Pratinjau ulasan Google Maps berhasil diambil", "success");
      }
    } catch {
      setPreviewNote(
        "Tidak dapat mengambil pratinjau otomatis saat ini. Anda tetap bisa mengisi nama reviewer, rating, dan teks komentar secara manual di bawah.",
      );
    } finally {
      setFetching(false);
    }
  }

  const trimmedUrl = url.trim();
  const showSnapshotFields = Boolean(trimmedUrl || snapshot);

  return (
    <div
      className="rounded-lg border p-3.5 space-y-3"
      style={{ borderColor: "var(--border)", backgroundColor: "var(--bg)" }}
    >
      <div className="space-y-0.5">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <MapPin size={15} className="text-blue-600 dark:text-blue-400" aria-hidden />
          <span>Link &amp; Snapshot Google Review (opsional)</span>
        </div>
        <p className="text-xs" style={{ color: "var(--muted)" }}>
          Tempel link ulasan Google Maps agar SPV bisa memverifikasi sekali klik
          dan komentar tetap terarsip. Jika tidak terkait ulasan (mis. promo),
          kolom ini boleh dikosongkan.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="flex-1">
          <label className="sr-only" htmlFor={`${idPrefix}-gr-url`}>
            Link Google Review
          </label>
          <input
            id={`${idPrefix}-gr-url`}
            type="url"
            className="input"
            maxLength={MAX_GOOGLE_REVIEW_URL_LENGTH}
            placeholder="https://maps.app.goo.gl/..."
            value={url}
            onChange={(e) => {
              const next = e.target.value;
              onUrlChange(next);
              if (duplicate) updateDuplicate(null);
              if (!next.trim()) {
                setPreviewNote(null);
                setHasAutoFetched(false);
                onSnapshotChange(null);
              }
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text").trim();
              if (pasted && validateGoogleReviewUrl(pasted).valid) {
                setTimeout(() => {
                  void fetchPreview(pasted);
                }, 0);
              }
            }}
          />
        </div>
        <button
          type="button"
          className="btn-outline h-10 px-3 text-xs sm:text-sm shrink-0"
          disabled={fetching || !trimmedUrl}
          onClick={() => void fetchPreview(url)}
        >
          {fetching ? (
            <>
              <Loader2 size={14} className="animate-spin" aria-hidden />
              Mengambil...
            </>
          ) : (
            <>
              <Search size={14} aria-hidden />
              Ambil Pratinjau
            </>
          )}
        </button>
      </div>

      {duplicate && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden />
          <span>
            Link ulasan ini sudah pernah digunakan pada berita acara{" "}
            <strong>{duplicate.statementNumber}</strong> (
            {formatLongDateID(duplicate.statementDate)}). Gunakan link ulasan
            lain untuk mencegah klaim ganda.
          </span>
        </div>
      )}

      {previewNote && !duplicate && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          {previewNote}
        </div>
      )}

      {showSnapshotFields && (
        <div className="space-y-3 pt-1">
          {trimmedUrl && isAllowedGoogleReviewUrl(trimmedUrl) && (
            <GoogleReviewCard url={trimmedUrl} snapshot={snapshot} compact />
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label text-xs" htmlFor={`${idPrefix}-gr-reviewer`}>
                Nama Reviewer (opsional)
              </label>
              <input
                id={`${idPrefix}-gr-reviewer`}
                type="text"
                className="input mt-1 h-9 text-xs sm:text-sm"
                maxLength={MAX_GOOGLE_REVIEW_NAME_LENGTH}
                placeholder="Contoh: Budi Santoso"
                value={snapshot?.reviewer_name ?? ""}
                onChange={(e) =>
                  updateSnapshotField({ reviewer_name: e.target.value })
                }
              />
            </div>

            <div>
              <span className="label text-xs block">Rating Bintang (opsional)</span>
              <div className="mt-1 flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => {
                  const selected = (snapshot?.rating ?? 0) >= star;
                  return (
                    <button
                      key={star}
                      type="button"
                      aria-label={`Pilih rating ${star} bintang`}
                      aria-pressed={snapshot?.rating === star}
                      onClick={() =>
                        updateSnapshotField({
                          rating: snapshot?.rating === star ? null : star,
                        })
                      }
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md border hover:bg-[var(--hover)]"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <Star
                        size={16}
                        className={
                          selected
                            ? "fill-amber-400 text-amber-500"
                            : "text-slate-300 dark:text-slate-600"
                        }
                        aria-hidden
                      />
                    </button>
                  );
                })}
                {snapshot?.rating ? (
                  <span className="ml-1 text-xs font-medium tabular-nums">
                    {snapshot.rating}/5
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div>
            <label className="label text-xs" htmlFor={`${idPrefix}-gr-comment`}>
              Isi Komentar / Cuplikan Ulasan (opsional)
            </label>
            <textarea
              id={`${idPrefix}-gr-comment`}
              className="input mt-1 min-h-[76px] text-xs sm:text-sm"
              maxLength={MAX_GOOGLE_REVIEW_COMMENT_LENGTH}
              placeholder="Otomatis terisi jika pratinjau Google tersedia, atau tempel teks komentar ulasan di sini..."
              value={snapshot?.comment ?? ""}
              onChange={(e) => updateSnapshotField({ comment: e.target.value })}
            />
            <p className="mt-1 text-[11px]" style={{ color: "var(--muted)" }}>
              Tips: Anda juga bisa melampirkan screenshot ulasan di bagian Foto
              Bukti agar verifikasi makin lengkap.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
