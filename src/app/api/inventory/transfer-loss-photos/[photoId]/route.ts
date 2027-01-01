import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import {
  INVENTORY_LOCKED_ERROR,
  isInventoryEnabledForProfile,
} from "@/lib/inventoryAccess";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const BUCKET_NAME = "inv-transfer-loss-evidence";
const UuidSchema = z.string().uuid();

export async function GET(
  _req: Request,
  context: { params: Promise<{ photoId: string }> },
) {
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

  const { photoId } = await context.params;
  if (!UuidSchema.safeParse(photoId).success) {
    return NextResponse.json({ error: "ID foto tidak valid" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: photo, error: photoErr } = await supabase
    .from("inv_transfer_loss_photos")
    .select("id, transfer_id, storage_path, file_name, mime_type")
    .eq("id", photoId)
    .maybeSingle();

  if (photoErr || !photo) {
    return NextResponse.json({ error: "Foto tidak ditemukan" }, { status: 404 });
  }

  const meta = photo as {
    transfer_id: string;
    storage_path: string;
    file_name: string;
    mime_type: string;
  };
  const { data: tr } = await supabase
    .from("inv_transfers")
    .select("from_location_id, to_location_id")
    .eq("id", meta.transfer_id)
    .maybeSingle();

  const trRow = tr as { from_location_id: string; to_location_id: string } | null;
  if (
    !trRow ||
    (profile.role !== "super_admin" &&
      profile.outlet_id !== trRow.from_location_id &&
      profile.outlet_id !== trRow.to_location_id)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data: blob, error: dlErr } = await admin.storage
    .from(BUCKET_NAME)
    .download(meta.storage_path);

  if (dlErr || !blob) {
    return NextResponse.json(
      { error: dlErr?.message ?? "Gagal mengambil file foto" },
      { status: 404 },
    );
  }

  const buffer = Buffer.from(await blob.arrayBuffer());
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": meta.mime_type || "image/jpeg",
      "Cache-Control": "private, max-age=300",
    },
  });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ photoId: string }> },
) {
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

  const { photoId } = await context.params;
  if (!UuidSchema.safeParse(photoId).success) {
    return NextResponse.json({ error: "ID foto tidak valid" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: photo, error: photoErr } = await supabase
    .from("inv_transfer_loss_photos")
    .select("id, storage_path, uploaded_by")
    .eq("id", photoId)
    .maybeSingle();

  if (photoErr || !photo) {
    return NextResponse.json({ error: "Foto tidak ditemukan" }, { status: 404 });
  }

  const meta = photo as {
    id: string;
    storage_path: string;
    uploaded_by: string | null;
  };
  if (profile.role !== "super_admin" && meta.uploaded_by !== profile.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { error: delErr } = await supabase
    .from("inv_transfer_loss_photos")
    .delete()
    .eq("id", photoId);
  if (delErr) {
    return NextResponse.json({ error: delErr.message }, { status: 500 });
  }

  const admin = createAdminClient();
  await admin.storage.from(BUCKET_NAME).remove([meta.storage_path]);

  return NextResponse.json({ ok: true });
}
