import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import {
  detectImageMimeFromBytes,
  type DetectedImageMime,
} from "@/lib/imageMagicBytes";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const BUCKET_NAME = "merchant-campaign-screenshots";
const MAX_SCREENSHOTS_PER_CAMPAIGN = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_EXT: Record<DetectedImageMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const UuidSchema = z.string().uuid();
let bucketEnsured = false;

async function ensureBucketExists(admin: ReturnType<typeof createAdminClient>) {
  if (bucketEnsured) return null;
  const { data: bucket, error: getError } =
    await admin.storage.getBucket(BUCKET_NAME);
  if (bucket && !getError) {
    bucketEnsured = true;
    return null;
  }

  const { error: createError } = await admin.storage.createBucket(BUCKET_NAME, {
    public: false,
    fileSizeLimit: MAX_FILE_BYTES,
    allowedMimeTypes: Object.keys(ALLOWED_MIME_EXT),
  });
  if (
    createError &&
    !createError.message.toLowerCase().includes("already exists")
  ) {
    return createError.message;
  }
  bucketEnsured = true;
  return null;
}

export async function POST(req: Request) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

  const campaignId = String(formData.get("campaign_id") ?? "").trim();
  if (!UuidSchema.safeParse(campaignId).success) {
    return NextResponse.json(
      { error: "ID campaign tidak valid" },
      { status: 400 },
    );
  }

  const rawFiles = formData
    .getAll("files")
    .filter((item): item is File => item instanceof File);
  const captions = formData
    .getAll("captions")
    .map((item) => String(item ?? "").trim().slice(0, 200));

  if (rawFiles.length === 0) {
    return NextResponse.json(
      { error: "Pilih minimal 1 screenshot" },
      { status: 400 },
    );
  }
  if (rawFiles.length > MAX_SCREENSHOTS_PER_CAMPAIGN) {
    return NextResponse.json(
      { error: `Maksimal ${MAX_SCREENSHOTS_PER_CAMPAIGN} screenshot per item` },
      { status: 400 },
    );
  }

  const validatedFiles: Array<{
    file: File;
    bytes: Uint8Array;
    mime: DetectedImageMime;
    ext: string;
  }> = [];

  for (const file of rawFiles) {
    const claimedMime = (file.type || "").toLowerCase();
    if (!(claimedMime in ALLOWED_MIME_EXT)) {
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
    validatedFiles.push({
      file,
      bytes,
      mime: detectedMime,
      ext: ALLOWED_MIME_EXT[detectedMime],
    });
  }

  const supabase = await createClient();
  const { data: campaign, error: campaignError } = await supabase
    .from("merchant_campaigns")
    .select("id, outlet_id")
    .eq("id", campaignId)
    .maybeSingle();

  if (campaignError) {
    return NextResponse.json({ error: campaignError.message }, { status: 500 });
  }
  if (!campaign) {
    return NextResponse.json(
      { error: "Data campaign tidak ditemukan" },
      { status: 404 },
    );
  }

  const { count: existingCount, error: countError } = await supabase
    .from("merchant_campaign_screenshots")
    .select("id", { count: "exact", head: true })
    .eq("campaign_id", campaignId);

  if (countError) {
    return NextResponse.json({ error: countError.message }, { status: 500 });
  }

  if ((existingCount ?? 0) + rawFiles.length > MAX_SCREENSHOTS_PER_CAMPAIGN) {
    const remaining = Math.max(
      0,
      MAX_SCREENSHOTS_PER_CAMPAIGN - (existingCount ?? 0),
    );
    return NextResponse.json(
      {
        error:
          remaining === 0
            ? `Item ini sudah mencapai batas ${MAX_SCREENSHOTS_PER_CAMPAIGN} screenshot`
            : `Sisa slot screenshot hanya ${remaining} file`,
      },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const bucketError = await ensureBucketExists(admin);
  if (bucketError) {
    return NextResponse.json(
      { error: `Gagal menyiapkan penyimpanan screenshot: ${bucketError}` },
      { status: 500 },
    );
  }

  const uploadedPaths: string[] = [];
  const rowsToInsert: Array<{
    campaign_id: string;
    outlet_id: string;
    storage_path: string;
    file_name: string;
    mime_type: string;
    file_size: number;
    caption: string | null;
    uploaded_by: string;
  }> = [];

  try {
    for (let i = 0; i < validatedFiles.length; i++) {
      const { file, bytes, mime, ext } = validatedFiles[i];
      const storagePath = `${campaign.outlet_id}/${campaign.id}/${crypto.randomUUID()}.${ext}`;

      const { error: uploadError } = await admin.storage
        .from(BUCKET_NAME)
        .upload(storagePath, bytes, {
          contentType: mime,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(
          `Gagal mengunggah "${file.name}": ${uploadError.message}`,
        );
      }

      uploadedPaths.push(storagePath);
      rowsToInsert.push({
        campaign_id: campaign.id,
        outlet_id: campaign.outlet_id,
        storage_path: storagePath,
        file_name: (file.name || `screenshot-${i + 1}.${ext}`).slice(0, 180),
        mime_type: mime,
        file_size: bytes.byteLength,
        caption: captions[i] || null,
        uploaded_by: profile.id,
      });
    }

    const { data: inserted, error: insertError } = await supabase
      .from("merchant_campaign_screenshots")
      .insert(rowsToInsert)
      .select(
        "id, campaign_id, file_name, mime_type, file_size, caption, created_at",
      );

    if (insertError) {
      await admin.storage
        .from(BUCKET_NAME)
        .remove(uploadedPaths)
        .catch(() => {});
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, screenshots: inserted ?? [] });
  } catch (err: unknown) {
    if (uploadedPaths.length > 0) {
      await admin.storage
        .from(BUCKET_NAME)
        .remove(uploadedPaths)
        .catch(() => {});
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal mengunggah screenshot",
      },
      { status: 500 },
    );
  }
}
