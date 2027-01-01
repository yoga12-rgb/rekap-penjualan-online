import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import {
  INVENTORY_LOCKED_ERROR,
  isInventoryEnabledForProfile,
} from "@/lib/inventoryAccess";
import {
  detectImageMimeFromBytes,
  type DetectedImageMime,
} from "@/lib/imageMagicBytes";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const BUCKET_NAME = "inv-transfer-loss-evidence";
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_PHOTOS_PER_TRANSFER = 5;
const ALLOWED_MIME_EXT: Record<DetectedImageMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const UuidSchema = z.string().uuid();
let bucketEnsured = false;

async function ensureBucket(admin: ReturnType<typeof createAdminClient>) {
  if (bucketEnsured) return null;
  const { data: bucket, error: getErr } =
    await admin.storage.getBucket(BUCKET_NAME);
  if (bucket && !getErr) {
    bucketEnsured = true;
    return null;
  }
  const { error: createErr } = await admin.storage.createBucket(BUCKET_NAME, {
    public: false,
    fileSizeLimit: MAX_FILE_BYTES,
    allowedMimeTypes: Object.keys(ALLOWED_MIME_EXT),
  });
  if (createErr && !createErr.message.toLowerCase().includes("already exists")) {
    return createErr.message;
  }
  bucketEnsured = true;
  return null;
}

export async function POST(req: Request) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await isInventoryEnabledForProfile(profile))) {
    return NextResponse.json(
      { error: INVENTORY_LOCKED_ERROR },
      { status: 403 },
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

  const transferId = String(formData.get("transfer_id") ?? "").trim();
  const caption = String(formData.get("caption") ?? "").trim().slice(0, 300) || null;
  const rawFile = formData.get("file");

  if (!UuidSchema.safeParse(transferId).success) {
    return NextResponse.json(
      { error: "ID transfer tidak valid" },
      { status: 400 },
    );
  }
  if (!(rawFile instanceof File)) {
    return NextResponse.json(
      { error: "File foto bukti wajib diunggah" },
      { status: 400 },
    );
  }
  if (rawFile.size <= 0 || rawFile.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: "Ukuran foto harus antara 1 B hingga 5 MB" },
      { status: 400 },
    );
  }

  const bytes = new Uint8Array(await rawFile.arrayBuffer());
  const detectedMime = detectImageMimeFromBytes(bytes);
  if (!detectedMime) {
    return NextResponse.json(
      { error: "Format foto harus JPG, PNG, atau WebP yang valid" },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const { data: tr, error: trErr } = await supabase
    .from("inv_transfers")
    .select("id, from_location_id, to_location_id")
    .eq("id", transferId)
    .maybeSingle();

  if (trErr || !tr) {
    return NextResponse.json(
      { error: "Transfer tidak ditemukan" },
      { status: 404 },
    );
  }

  const row = tr as { from_location_id: string; to_location_id: string };
  if (
    profile.role !== "super_admin" &&
    profile.outlet_id !== row.from_location_id &&
    profile.outlet_id !== row.to_location_id
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { count: existingCount, error: countErr } = await supabase
    .from("inv_transfer_loss_photos")
    .select("id", { count: "exact", head: true })
    .eq("transfer_id", transferId);
  if (countErr) {
    return NextResponse.json({ error: countErr.message }, { status: 500 });
  }
  if ((existingCount ?? 0) >= MAX_PHOTOS_PER_TRANSFER) {
    return NextResponse.json(
      { error: `Maksimal ${MAX_PHOTOS_PER_TRANSFER} foto bukti per surat transfer` },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const bucketErr = await ensureBucket(admin);
  if (bucketErr) {
    return NextResponse.json({ error: bucketErr }, { status: 500 });
  }

  const ext = ALLOWED_MIME_EXT[detectedMime];
  const storagePath = `${transferId}/${randomUUID()}.${ext}`;
  const { error: uploadErr } = await admin.storage
    .from(BUCKET_NAME)
    .upload(storagePath, bytes, { contentType: detectedMime, upsert: false });

  if (uploadErr) {
    return NextResponse.json({ error: uploadErr.message }, { status: 500 });
  }

  const { data: inserted, error: insErr } = await supabase
    .from("inv_transfer_loss_photos")
    .insert({
      transfer_id: transferId,
      storage_path: storagePath,
      file_name: rawFile.name.slice(0, 180) || `loss.${ext}`,
      mime_type: detectedMime,
      file_size: bytes.byteLength,
      caption,
      uploaded_by: profile.id,
    })
    .select("id, file_name, mime_type, file_size, caption, uploaded_by, created_at")
    .single();

  if (insErr) {
    await admin.storage.from(BUCKET_NAME).remove([storagePath]);
    return NextResponse.json({ error: insErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, photo: inserted });
}
