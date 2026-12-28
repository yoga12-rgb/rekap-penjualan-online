import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import {
  detectImageMimeFromBytes,
  type DetectedImageMime,
} from "@/lib/imageMagicBytes";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const BUCKET_NAME = "product-statement-evidence";
const MAX_PHOTOS_PER_STATEMENT = 3;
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
  const { data: bucket, error: getError } = await admin.storage.getBucket(BUCKET_NAME);
  if (bucket && !getError) {
    bucketEnsured = true;
    return null;
  }

  const { error: createError } = await admin.storage.createBucket(BUCKET_NAME, {
    public: false,
    fileSizeLimit: MAX_FILE_BYTES,
    allowedMimeTypes: Object.keys(ALLOWED_MIME_EXT),
  });
  if (createError && !createError.message.toLowerCase().includes("already exists")) {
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
    return NextResponse.json({ error: "Payload form tidak valid" }, { status: 400 });
  }

  const statementId = String(formData.get("statement_id") ?? "").trim();
  if (!UuidSchema.safeParse(statementId).success) {
    return NextResponse.json({ error: "ID surat pernyataan tidak valid" }, { status: 400 });
  }

  const rawFiles = formData.getAll("files").filter((item): item is File => item instanceof File);
  const captions = formData.getAll("captions").map((item) => String(item ?? "").trim().slice(0, 200));

  if (rawFiles.length === 0) {
    return NextResponse.json({ error: "Pilih minimal 1 foto bukti" }, { status: 400 });
  }
  if (rawFiles.length > MAX_PHOTOS_PER_STATEMENT) {
    return NextResponse.json(
      { error: `Maksimal ${MAX_PHOTOS_PER_STATEMENT} foto bukti per surat` },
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
        { error: `Isi file "${file.name}" bukan gambar JPG, PNG, atau WebP yang valid` },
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
  const { data: statement, error: statementError } = await supabase
    .from("product_statements")
    .select("id, outlet_id, status")
    .eq("id", statementId)
    .maybeSingle();

  if (statementError) {
    return NextResponse.json({ error: statementError.message }, { status: 500 });
  }
  if (!statement) {
    return NextResponse.json({ error: "Surat pernyataan tidak ditemukan" }, { status: 404 });
  }

  if (
    profile.role !== "super_admin" &&
    (statement.outlet_id !== profile.outlet_id || statement.status !== "pending_spv")
  ) {
    return NextResponse.json(
      { error: "Surat sudah diproses SPV atau bukan milik outlet Anda" },
      { status: 403 },
    );
  }

  const { count: existingCount, error: countError } = await supabase
    .from("product_statement_photos")
    .select("id", { count: "exact", head: true })
    .eq("statement_id", statementId);

  if (countError) {
    return NextResponse.json({ error: countError.message }, { status: 500 });
  }

  if ((existingCount ?? 0) + rawFiles.length > MAX_PHOTOS_PER_STATEMENT) {
    const remaining = Math.max(0, MAX_PHOTOS_PER_STATEMENT - (existingCount ?? 0));
    return NextResponse.json(
      {
        error:
          remaining === 0
            ? `Surat ini sudah mencapai batas ${MAX_PHOTOS_PER_STATEMENT} foto bukti`
            : `Sisa slot foto bukti hanya ${remaining} file`,
      },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const bucketError = await ensureBucketExists(admin);
  if (bucketError) {
    return NextResponse.json(
      { error: `Gagal menyiapkan penyimpanan foto: ${bucketError}` },
      { status: 500 },
    );
  }

  const uploadedPaths: string[] = [];
  const rowsToInsert: Array<{
    statement_id: string;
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
      const storagePath = `${statement.outlet_id}/${statement.id}/${crypto.randomUUID()}.${ext}`;

      const { error: uploadError } = await admin.storage
        .from(BUCKET_NAME)
        .upload(storagePath, bytes, {
          contentType: mime,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Gagal mengunggah "${file.name}": ${uploadError.message}`);
      }

      uploadedPaths.push(storagePath);
      rowsToInsert.push({
        statement_id: statement.id,
        storage_path: storagePath,
        file_name: (file.name || `bukti-${i + 1}.${ext}`).slice(0, 180),
        mime_type: mime,
        file_size: bytes.byteLength,
        caption: captions[i] || null,
        uploaded_by: profile.id,
      });
    }

    const { data: insertedPhotos, error: insertError } = await supabase
      .from("product_statement_photos")
      .insert(rowsToInsert)
      .select("id, statement_id, storage_path, file_name, mime_type, file_size, caption, created_at");

    if (insertError) {
      await admin.storage.from(BUCKET_NAME).remove(uploadedPaths).catch(() => {});
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, photos: insertedPhotos ?? [] });
  } catch (err: unknown) {
    if (uploadedPaths.length > 0) {
      await admin.storage.from(BUCKET_NAME).remove(uploadedPaths).catch(() => {});
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mengunggah foto bukti" },
      { status: 500 },
    );
  }
}
