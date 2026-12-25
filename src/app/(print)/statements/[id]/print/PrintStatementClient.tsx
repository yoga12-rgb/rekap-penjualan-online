/* eslint-disable @next/next/no-img-element */
"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { isoToWIBDisplay } from "@/lib/date";
import { isAllowedGoogleReviewUrl } from "@/lib/googleReview";
import {
  formatLongDateID,
  formatStatementProductLine,
  statementEvidenceUrl,
  type ProductStatement,
} from "@/app/(app)/statements/statementData";

export function PrintStatementClient({
  statement,
}: {
  statement: ProductStatement;
}) {
  const isApprovedWithSig =
    statement.status === "approved" && Boolean(statement.spv_signature_data);
  const photos = statement.product_statement_photos ?? [];
  const items = [...(statement.product_statement_items ?? [])].sort(
    (a, b) => a.sort_order - b.sort_order,
  );

  const hasGoogleReview =
    Boolean(statement.google_review_url) &&
    isAllowedGoogleReviewUrl(statement.google_review_url ?? "");
  const reviewSnapshot = statement.google_review_snapshot ?? null;
  const reviewRating =
    reviewSnapshot?.rating &&
    reviewSnapshot.rating >= 1 &&
    reviewSnapshot.rating <= 5
      ? Math.round(reviewSnapshot.rating)
      : null;

  const [includeSpvSig, setIncludeSpvSig] = useState(isApprovedWithSig);
  const [includeAuditMeta, setIncludeAuditMeta] = useState(true);
  const [includePhotos, setIncludePhotos] = useState(photos.length > 0);
  const [includeGoogleReview, setIncludeGoogleReview] = useState(hasGoogleReview);

  const showSpvSignature = isApprovedWithSig && includeSpvSig;

  return (
    <div className="py-4 px-3 sm:py-6 sm:px-6 print:p-0">
      {/* Toolbar Kontrol (disembunyikan saat cetak) */}
      <div className="print:hidden mx-auto mb-4 max-w-[210mm] rounded-lg border border-slate-300 bg-white p-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/statements?tab=list"
            prefetch={false}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
          >
            <ArrowLeft size={16} />
            Kembali
          </Link>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
            {isApprovedWithSig && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSpvSig}
                  onChange={(e) => setIncludeSpvSig(e.target.checked)}
                />
                <span>Sertakan TTD SPV</span>
              </label>
            )}
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeAuditMeta}
                onChange={(e) => setIncludeAuditMeta(e.target.checked)}
              />
              <span>No. Surat &amp; Audit</span>
            </label>
            {photos.length > 0 && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePhotos}
                  onChange={(e) => setIncludePhotos(e.target.checked)}
                />
                <span>Lampiran Foto ({photos.length})</span>
              </label>
            )}
            {hasGoogleReview && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeGoogleReview}
                  onChange={(e) => setIncludeGoogleReview(e.target.checked)}
                />
                <span>Sertakan Ulasan Google Maps</span>
              </label>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
        >
          <Printer size={16} />
          Cetak / Simpan PDF
        </button>
      </div>

      {/* Lembar A4 Surat Pernyataan Produk (mengikuti surat fisik) */}
      <article
        className="mx-auto w-full max-w-[210mm] min-h-[267mm] bg-white text-black shadow-lg print:shadow-none print:max-w-none print:min-h-0 px-8 py-12 sm:px-14 sm:py-16 print:px-6 print:py-6"
        style={{ fontFamily: '"Times New Roman", Times, Georgia, serif' }}
      >
        <header className="text-center mb-10">
          <h1 className="text-[19px] sm:text-[21px] font-bold tracking-wide underline underline-offset-4">
            SURAT PERNYATAAN PRODUK
          </h1>
          {includeAuditMeta && (
            <p className="mt-2 text-[12px] text-neutral-600 font-sans">
              No. {statement.statement_number}
              {statement.outlets?.name ? ` · Outlet ${statement.outlets.name}` : ""}
            </p>
          )}
        </header>

        <p className="text-[15px] leading-relaxed mb-6">
          Yang bertanda tangan di bawah ini menyatakan dengan sebenarnya
          mengenai kondisi/status produk berikut:
        </p>

        {/* Field Identitas bergaris titik-titik seperti formulir fisik */}
        <dl className="space-y-3 text-[15px] mb-8">
          <div className="grid grid-cols-[135px_14px_1fr] items-baseline">
            <dt className="font-bold">Tanggal</dt>
            <dd>:</dd>
            <dd className="border-b border-dotted border-black pb-0.5 min-h-[24px]">
              {formatLongDateID(statement.statement_date)}
            </dd>
          </div>
          <div className="grid grid-cols-[135px_14px_1fr] items-baseline">
            <dt className="font-bold">Nama</dt>
            <dd>:</dd>
            <dd className="border-b border-dotted border-black pb-0.5 min-h-[24px]">
              {statement.cashier_name}
            </dd>
          </div>
          <div className="grid grid-cols-[135px_14px_1fr] items-baseline">
            <dt className="font-bold">Divisi</dt>
            <dd>:</dd>
            <dd className="border-b border-dotted border-black pb-0.5 min-h-[24px]">
              {statement.division}
            </dd>
          </div>
          <div className="grid grid-cols-[135px_14px_1fr] items-start">
            <dt className="font-bold">Nama Produk</dt>
            <dd>:</dd>
            <dd className="space-y-1.5">
              {items.length <= 1 ? (
                <div className="border-b border-dotted border-black pb-0.5 min-h-[24px]">
                  {items.length === 1
                    ? formatStatementProductLine(
                        items[0].product_name,
                        items[0].qty,
                      )
                    : "-"}
                </div>
              ) : (
                items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="border-b border-dotted border-black pb-0.5 min-h-[24px]"
                  >
                    {idx + 1}.{" "}
                    {formatStatementProductLine(item.product_name, item.qty)}
                  </div>
                ))
              )}
            </dd>
          </div>
        </dl>

        {/* Kotak Keterangan */}
        <section className="mb-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
            <h2 className="text-[15px] font-bold">Keterangan:</h2>
            {statement.product_statement_categories?.name && (
              <span className="text-[12px] text-neutral-700">
                Kategori: {statement.product_statement_categories.name}
              </span>
            )}
          </div>
          <div className="border border-black min-h-[140px] p-4 text-[15px] leading-relaxed whitespace-pre-wrap">
            {statement.description}
          </div>
        </section>

        {includeGoogleReview && hasGoogleReview && statement.google_review_url && (
          <section className="mb-8 border border-black p-3.5 text-[13px] leading-relaxed break-inside-avoid">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1.5">
              <h2 className="font-bold">Bukti Ulasan Google Maps</h2>
              {reviewRating !== null && (
                <span className="text-[13px]">
                  {"★".repeat(reviewRating)}
                  {"☆".repeat(5 - reviewRating)} ({reviewRating}/5)
                </span>
              )}
            </div>
            {reviewSnapshot?.reviewer_name && (
              <p className="mb-1">
                <strong>Pengulas:</strong> {reviewSnapshot.reviewer_name}
              </p>
            )}
            {reviewSnapshot?.comment && (
              <blockquote className="mb-2 italic whitespace-pre-wrap">
                &ldquo;{reviewSnapshot.comment}&rdquo;
              </blockquote>
            )}
            <p className="text-[11px] font-sans text-neutral-700 break-all">
              <strong>Link:</strong>{" "}
              <a
                href={statement.google_review_url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
              >
                {statement.google_review_url}
              </a>
            </p>
          </section>
        )}

        <p className="text-[15px] leading-relaxed mb-14">
          Demikian surat pernyataan ini dibuat dengan sebenarnya untuk dapat
          dipergunakan sebagaimana mestinya dan penuh tanggung jawab.
        </p>

        {/* Dua Kolom Tanda Tangan */}
        <section className="grid grid-cols-2 gap-8 text-center text-[15px]">
          {/* Kiri: Kasir */}
          <div className="flex flex-col items-center">
            <p className="mb-2">Yang Mengajukan,</p>
            <div className="h-[92px] w-full flex items-center justify-center">
              {statement.cashier_signature_data ? (
                <img
                  src={statement.cashier_signature_data}
                  alt={`Tanda tangan ${statement.cashier_name}`}
                  className="max-h-[86px] max-w-[200px] w-auto object-contain"
                />
              ) : (
                <span className="sr-only">Tanda tangan kasir tidak tersedia</span>
              )}
            </div>
            <div className="min-w-[200px] border-b border-dotted border-black pb-0.5 px-2">
              ( {statement.cashier_name} )
            </div>
            <p className="mt-1.5 text-[14px]">Kasir</p>
          </div>

          {/* Kanan: Supervisor (SPV) */}
          <div className="flex flex-col items-center">
            <p className="mb-2">Mengetahui,</p>
            <div className="h-[92px] w-full flex items-center justify-center">
              {showSpvSignature && statement.spv_signature_data ? (
                <img
                  src={statement.spv_signature_data}
                  alt={`Tanda tangan ${statement.spv_name ?? "SPV"}`}
                  className="max-h-[86px] max-w-[200px] w-auto object-contain"
                />
              ) : (
                <span className="sr-only">Kosong untuk tanda tangan basah</span>
              )}
            </div>
            <div className="min-w-[200px] border-b border-dotted border-black pb-0.5 px-2">
              {showSpvSignature && statement.spv_name
                ? `( ${statement.spv_name} )`
                : "( ...................................... )"}
            </div>
            <p className="mt-1.5 text-[14px]">Supervisor (SPV)</p>
          </div>
        </section>

        {/* Catatan Audit Halus */}
        {includeAuditMeta && (
          <footer className="mt-16 pt-3 border-t border-neutral-300 text-[10px] text-neutral-500 font-sans flex flex-wrap justify-between gap-2">
            <span>
              Tercatat digital · TTD Kasir:{" "}
              {isoToWIBDisplay(statement.cashier_signed_at)} WIB
            </span>
            {showSpvSignature && statement.spv_signed_at ? (
              <span>
                Disetujui SPV: {isoToWIBDisplay(statement.spv_signed_at)} WIB
              </span>
            ) : statement.status === "rejected" ? (
              <span>Status: Ditolak SPV</span>
            ) : (
              <span>Status: Menunggu tanda tangan SPV</span>
            )}
          </footer>
        )}
      </article>

      {/* Halaman 2: Lampiran Foto Bukti */}
      {includePhotos && photos.length > 0 && (
        <article
          className="mx-auto mt-6 print:mt-0 w-full max-w-[210mm] bg-white text-black shadow-lg print:shadow-none print:max-w-none px-8 py-10 sm:px-14 sm:py-12 print:px-6 print:py-6 break-before-page"
          style={{ fontFamily: '"Times New Roman", Times, Georgia, serif' }}
        >
          <header className="border-b border-black pb-3 mb-6">
            <h2 className="text-[17px] font-bold uppercase tracking-wide">
              Lampiran Foto Bukti
            </h2>
            <p className="text-[12px] text-neutral-700 font-sans mt-1">
              Berita Acara No. {statement.statement_number} ·{" "}
              {formatLongDateID(statement.statement_date)} ·{" "}
              {statement.outlets?.name ?? "-"}
            </p>
          </header>

          <div className="space-y-6">
            {photos.map((photo, idx) => (
              <figure
                key={photo.id}
                className="border border-neutral-400 p-3 break-inside-avoid"
              >
                <div className="flex items-center justify-center bg-neutral-50">
                  <img
                    src={statementEvidenceUrl(photo.id)}
                    alt={photo.caption || photo.file_name}
                    className="max-h-[300px] w-auto object-contain"
                  />
                </div>
                <figcaption className="mt-2 text-[13px] text-neutral-800 font-sans">
                  <strong>Foto {idx + 1}:</strong>{" "}
                  {photo.caption || photo.file_name}
                </figcaption>
              </figure>
            ))}
          </div>
        </article>
      )}
    </div>
  );
}
