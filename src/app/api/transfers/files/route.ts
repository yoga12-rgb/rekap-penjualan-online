import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import {
  detectImageMimeFromBytes,
  type DetectedImageMime,
} from "@/lib/imageMagicBytes";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const BUCKET_NAME = "transfer-proof-files";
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

type FileEntry = {
  kind: "transfer_proof" | "pos_receipt" | "shipping_receipt";
  file: File;
  bytes: Uint8Array;
  mime: DetectedImageMime;
  ext: string;
  sha256: string;
};

async function validateFileEntry(
  file: File,
  kind: "transfer_proof" | "pos_receipt" | "shipping_receipt",
): Promise<{ ok: true; entry: FileEntry } | { ok: false; error: string }> {
  const claimedMime = (file.type || "").toLowerCase();
  if (!(claimedMime in ALLOWED_MIME_EXT)) {
    return {
      ok: false,
      error: `Format file "${file.name}" harus JPG, PNG, atau WebP`,
    };
  }
  if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
    return {
      ok: false,
      error: `Ukuran file "${file.name}" harus di bawah 5 MB`,
    };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detectedMime = detectImageMimeFromBytes(bytes);
  if (!detectedMime) {
    return {
      ok: false,
      error: `Isi file "${file.name}" bukan gambar JPG, PNG, atau WebP yang valid`,
    };
  }
  return {
    ok: true,
    entry: {
      kind,
      file,
      bytes,
      mime: detectedMime,
      ext: ALLOWED_MIME_EXT[detectedMime],
      sha256: createHash("sha256").update(bytes).digest("hex"),
    },
  };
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

  const proofId = String(formData.get("transfer_proof_id") ?? "").trim();
  if (!UuidSchema.safeParse(proofId).success) {
    return NextResponse.json(
      { error: "ID bukti transfer tidak valid" },
      { status: 400 },
    );
  }

  const rawTransfer = formData.get("transfer_file");
  const rawReceipt = formData.get("receipt_file");
  const rawShipping = formData.get("shipping_file");
  const transferFile = rawTransfer instanceof File ? rawTransfer : null;
  const receiptFile = rawReceipt instanceof File ? rawReceipt : null;
  const shippingFile = rawShipping instanceof File ? rawShipping : null;

  if (!transferFile && !receiptFile && !shippingFile) {
    return NextResponse.json(
      { error: "Pilih minimal 1 file foto untuk diunggah" },
      { status: 400 },
    );
  }

  const entries: FileEntry[] = [];
  if (transferFile) {
    const res = await validateFileEntry(transferFile, "transfer_proof");
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
    entries.push(res.entry);
  }
  if (receiptFile) {
    const res = await validateFileEntry(receiptFile, "pos_receipt");
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
    entries.push(res.entry);
  }
  if (shippingFile) {
    const res = await validateFileEntry(shippingFile, "shipping_receipt");
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
    entries.push(res.entry);
  }

  const supabase = await createClient();
  const { data: proof, error: proofError } = await supabase
    .from("transfer_proofs")
    .select("id, outlet_id, status")
    .eq("id", proofId)
    .maybeSingle();

  if (proofError) {
    return NextResponse.json({ error: proofError.message }, { status: 500 });
  }
  if (!proof) {
    return NextResponse.json(
      { error: "Data bukti transfer tidak ditemukan" },
      { status: 404 },
    );
  }
  if (profile.role !== "super_admin" && proof.status === "verified") {
    return NextResponse.json(
      { error: "Data sudah diverifikasi admin dan terkunci" },
      { status: 403 },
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

  const { data: existingRows } = await supabase
    .from("transfer_proof_files")
    .select("id, file_kind, storage_path")
    .eq("transfer_proof_id", proofId);

  const existingByKind = new Map(
    (existingRows ?? []).map((r) => [String(r.file_kind), r]),
  );

  const uploadedPaths: string[] = [];
  const oldPathsToRemove: string[] = [];
  const savedFiles: unknown[] = [];
  let duplicatePhoto = false;

  try {
    for (const entry of entries) {
      const storagePath = `${proof.outlet_id}/${proof.id}/${entry.kind}-${crypto.randomUUID()}.${entry.ext}`;
      const { error: uploadError } = await admin.storage
        .from(BUCKET_NAME)
        .upload(storagePath, entry.bytes, {
          contentType: entry.mime,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(
          `Gagal mengunggah "${entry.file.name}": ${uploadError.message}`,
        );
      }
      uploadedPaths.push(storagePath);

      const oldRow = existingByKind.get(entry.kind);
      if (oldRow?.id) {
        const { error: delOldError } = await supabase
          .from("transfer_proof_files")
          .delete()
          .eq("id", oldRow.id);
        if (delOldError) {
          throw new Error(delOldError.message);
        }
        if (oldRow.storage_path) {
          oldPathsToRemove.push(String(oldRow.storage_path));
        }
      }

      const { data: inserted, error: insertError } = await supabase
        .from("transfer_proof_files")
        .insert({
          transfer_proof_id: proof.id,
          outlet_id: proof.outlet_id,
          file_kind: entry.kind,
          storage_path: storagePath,
          file_name: (
            entry.file.name || `${entry.kind}.${entry.ext}`
          ).slice(0, 180),
          mime_type: entry.mime,
          file_size: entry.bytes.byteLength,
          file_sha256: entry.sha256,
          uploaded_by: profile.id,
        })
        .select(
          "id, transfer_proof_id, file_kind, file_name, mime_type, file_size, file_sha256, created_at",
        )
        .single();

      if (insertError) {
        throw new Error(insertError.message);
      }
      savedFiles.push(inserted);

      if (entry.kind === "transfer_proof") {
        const { data: dupRows } = await admin
          .from("transfer_proof_files")
          .select("id")
          .eq("file_kind", "transfer_proof")
          .eq("file_sha256", entry.sha256)
          .neq("transfer_proof_id", proof.id)
          .limit(1);
        if (dupRows && dupRows.length > 0) {
          duplicatePhoto = true;
        }
      }
    }

    if (oldPathsToRemove.length > 0) {
      await admin.storage
        .from(BUCKET_NAME)
        .remove(oldPathsToRemove)
        .catch(() => {});
    }

    return NextResponse.json({
      ok: true,
      files: savedFiles,
      duplicatePhoto,
    });
  } catch (err: unknown) {
    if (uploadedPaths.length > 0) {
      await admin.storage
        .from(BUCKET_NAME)
        .remove(uploadedPaths)
        .catch(() => {});
    }
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Gagal mengunggah foto",
      },
      { status: 500 },
    );
  }
}
