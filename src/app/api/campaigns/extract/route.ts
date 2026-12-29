import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_CAMPAIGN_SCREENSHOTS } from "@/app/(app)/ad-costs/campaignData";
import { getProfile } from "@/lib/auth";
import {
  buildCampaignExtractionMessages,
  parseCampaignExtractionResponse,
} from "@/lib/campaignExtract";
import { todayWIBKey } from "@/lib/date";
import {
  detectImageMimeFromBytes,
  type DetectedImageMime,
} from "@/lib/imageMagicBytes";
import { getCachedMerchantOptions } from "@/lib/mastersCache";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const BUCKET_NAME = "merchant-campaign-screenshots";
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const EntryTypeSchema = z.enum(["active_campaign", "platform_offer"]);
const UuidSchema = z.string().uuid();

const RESPONSE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = "name" in err ? String(err.name) : "";
  return name === "AbortError" || name === "TimeoutError";
}

export async function POST(req: Request) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Fitur baca otomatis belum aktif karena DEEPSEEK_API_KEY belum diatur di server.",
      },
      { status: 503 },
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Payload form tidak valid" },
      { status: 400 },
    );
  }

  const rawEntryType = String(formData.get("entry_type") ?? "active_campaign").trim();
  const entryTypeParsed = EntryTypeSchema.safeParse(rawEntryType || "active_campaign");
  if (!entryTypeParsed.success) {
    return NextResponse.json(
      { error: "Jenis campaign tidak valid" },
      { status: 400 },
    );
  }
  const entryType = entryTypeParsed.data;

  const rawFiles = formData
    .getAll("files")
    .filter((item): item is File => item instanceof File);

  const rawExistingIds = formData
    .getAll("existing_screenshot_ids")
    .map((item) => String(item ?? "").trim())
    .filter(Boolean);

  const existingIds: string[] = [];
  const seenIds = new Set<string>();
  for (const id of rawExistingIds) {
    if (!UuidSchema.safeParse(id).success) {
      return NextResponse.json(
        { error: "ID screenshot tersimpan tidak valid" },
        { status: 400 },
      );
    }
    if (!seenIds.has(id)) {
      seenIds.add(id);
      existingIds.push(id);
    }
  }

  const totalImages = rawFiles.length + existingIds.length;
  if (totalImages === 0) {
    return NextResponse.json(
      { error: "Pilih minimal 1 screenshot terlebih dahulu" },
      { status: 400 },
    );
  }
  if (totalImages > MAX_CAMPAIGN_SCREENSHOTS) {
    return NextResponse.json(
      { error: `Maksimal ${MAX_CAMPAIGN_SCREENSHOTS} screenshot per pembacaan` },
      { status: 400 },
    );
  }

  const images: Array<{ mime: DetectedImageMime; base64: string }> = [];

  for (const file of rawFiles) {
    const claimedMime = (file.type || "").toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(claimedMime)) {
      return NextResponse.json(
        { error: `Format file "${file.name}" harus JPG, PNG, atau WebP` },
        { status: 400 },
      );
    }
    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: `Ukuran file "${file.name}" harus di bawah 5 MB` },
        { status: 400 },
      );
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const detectedMime = detectImageMimeFromBytes(bytes);
    if (!detectedMime) {
      return NextResponse.json(
        {
          error: `Isi file "${file.name}" bukan gambar JPG, PNG, atau WebP yang valid`,
        },
        { status: 400 },
      );
    }
    images.push({
      mime: detectedMime,
      base64: Buffer.from(bytes).toString("base64"),
    });
  }

  if (existingIds.length > 0) {
    const supabase = await createClient();
    const { data: rows, error: rowsError } = await supabase
      .from("merchant_campaign_screenshots")
      .select("id, storage_path")
      .in("id", existingIds);

    if (rowsError) {
      return NextResponse.json({ error: rowsError.message }, { status: 500 });
    }
    if (!rows || rows.length < existingIds.length) {
      return NextResponse.json(
        { error: "Sebagian screenshot tersimpan tidak ditemukan" },
        { status: 404 },
      );
    }

    const rowMap = new Map(rows.map((r) => [String(r.id), String(r.storage_path)]));
    const admin = createAdminClient();

    for (const id of existingIds) {
      const storagePath = rowMap.get(id);
      if (!storagePath) {
        return NextResponse.json(
          { error: "Screenshot tersimpan tidak ditemukan" },
          { status: 404 },
        );
      }
      const { data: blob, error: downloadError } = await admin.storage
        .from(BUCKET_NAME)
        .download(storagePath);
      if (downloadError || !blob) {
        return NextResponse.json(
          { error: "Gagal mengunduh screenshot tersimpan" },
          { status: 404 },
        );
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const detectedMime = detectImageMimeFromBytes(bytes);
      if (!detectedMime) {
        return NextResponse.json(
          { error: "File screenshot tersimpan bukan gambar yang valid" },
          { status: 400 },
        );
      }
      images.push({
        mime: detectedMime,
        base64: Buffer.from(bytes).toString("base64"),
      });
    }
  }

  const { data: merchantRows } = await getCachedMerchantOptions();
  const merchants = (merchantRows ?? []).map((m) => ({
    id: String(m.id),
    name: String(m.name),
  }));

  const model = process.env.DEEPSEEK_VISION_MODEL?.trim() || "deepseek-flash";
  const baseUrl = (
    process.env.DEEPSEEK_BASE_URL?.trim() || "https://api.deepseek.com"
  ).replace(/\/+$/, "");

  const messages = buildCampaignExtractionMessages({
    entryType,
    todayWib: todayWIBKey(),
    merchants,
    images,
  });

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.1,
        max_tokens: 2048,
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(35_000),
    });
  } catch (err: unknown) {
    if (isTimeoutError(err)) {
      return NextResponse.json(
        {
          error:
            "Waktu baca screenshot habis. Coba lagi dengan gambar yang lebih jelas atau isi form secara manual.",
        },
        { status: 504 },
      );
    }
    return NextResponse.json(
      {
        error:
          "Gagal terhubung ke layanan DeepSeek. Coba lagi beberapa saat atau isi form secara manual.",
      },
      { status: 502 },
    );
  }

  if (!upstreamRes.ok) {
    if (upstreamRes.status === 401 || upstreamRes.status === 403) {
      return NextResponse.json(
        {
          error:
            "DEEPSEEK_API_KEY tidak valid atau tidak memiliki izin akses. Periksa pengaturan di server.",
        },
        { status: 502 },
      );
    }
    if (upstreamRes.status === 402) {
      return NextResponse.json(
        {
          error:
            "Saldo atau kuota akun DeepSeek habis. Silakan isi saldo atau lanjutkan input manual.",
        },
        { status: 502 },
      );
    }
    if (upstreamRes.status === 429) {
      return NextResponse.json(
        {
          error:
            "Permintaan ke DeepSeek sedang penuh. Tunggu sebentar lalu coba lagi.",
        },
        { status: 429 },
      );
    }
    return NextResponse.json(
      {
        error:
          "Layanan baca screenshot sedang bermasalah. Coba lagi nanti atau isi form secara manual.",
      },
      { status: 502 },
    );
  }

  let upstreamJson: unknown;
  try {
    upstreamJson = await upstreamRes.json();
  } catch {
    return NextResponse.json(
      {
        error:
          "Hasil baca screenshot tidak dapat diproses. Coba lagi atau isi form secara manual.",
      },
      { status: 502 },
    );
  }

  const rawContent =
    upstreamJson &&
    typeof upstreamJson === "object" &&
    "choices" in upstreamJson &&
    Array.isArray((upstreamJson as { choices?: unknown[] }).choices)
      ? (
          (upstreamJson as { choices: Array<{ message?: { content?: unknown } }> })
            .choices[0]?.message?.content ?? null
        )
      : null;

  const parsed = parseCampaignExtractionResponse(rawContent, entryType, merchants);
  if ("error" in parsed) {
    return NextResponse.json(
      {
        error:
          "Hasil baca screenshot tidak dapat diproses. Coba lagi atau isi form secara manual.",
      },
      { status: 502 },
    );
  }

  return NextResponse.json(
    { ok: true, extracted: parsed.data, model },
    { status: 200, headers: RESPONSE_HEADERS },
  );
}
