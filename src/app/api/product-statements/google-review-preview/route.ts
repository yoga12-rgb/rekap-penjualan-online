import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import {
  normalizeGoogleReviewUrl,
  parseGoogleReviewHtmlMetadata,
  resolveGoogleReviewUrlServer,
  validateGoogleReviewUrl,
} from "@/lib/googleReview";
import { createAdminClient } from "@/lib/supabase/server";

const PreviewBodySchema = z.object({
  url: z.string().trim().min(1, "Link Google Review wajib diisi"),
  excludeStatementId: z.string().uuid().optional(),
});

export async function POST(req: Request) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Body JSON tidak valid" }, { status: 400 });
  }

  const parsed = PreviewBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Link Google Review tidak valid" },
      { status: 400 },
    );
  }

  const validated = validateGoogleReviewUrl(parsed.data.url);
  if (!validated.valid) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  const resolved = await resolveGoogleReviewUrlServer(validated.value);
  const normalizedUrl = normalizeGoogleReviewUrl(validated.value, resolved.resolvedUrl);

  const admin = createAdminClient();
  let dupQuery = admin
    .from("product_statements")
    .select("id, statement_number, statement_date")
    .eq("google_review_normalized_url", normalizedUrl)
    .neq("status", "rejected")
    .limit(1);

  if (parsed.data.excludeStatementId) {
    dupQuery = dupQuery.neq("id", parsed.data.excludeStatementId);
  }

  const { data: dupRow } = await dupQuery.maybeSingle();
  const duplicate = dupRow
    ? {
        statementNumber: String(dupRow.statement_number),
        statementDate: String(dupRow.statement_date),
      }
    : null;

  const snapshot = resolved.html
    ? parseGoogleReviewHtmlMetadata(resolved.html, resolved.resolvedUrl)
    : {
        reviewer_name: null,
        rating: null,
        comment: null,
        place_name: null,
        resolved_url: resolved.resolvedUrl,
        fetched_at: new Date().toISOString(),
        source: "manual" as const,
      };

  const hasComment = Boolean(snapshot.comment);
  const partial = resolved.blocked || !hasComment;
  const message = partial
    ? "Link ulasan valid & terverifikasi (anti-duplikat aktif). Google Maps tidak menyediakan isi teks komentar secara otomatis — Anda dapat menempel komentar asli di bawah (opsional) atau melampirkan screenshot di Foto Bukti."
    : null;

  return NextResponse.json(
    {
      normalizedUrl,
      resolvedUrl: snapshot.resolved_url,
      snapshot,
      duplicate,
      partial,
      message,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
