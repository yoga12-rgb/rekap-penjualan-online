import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const BUCKET_NAME = "merchant-campaign-screenshots";
const UuidSchema = z.string().uuid();

export async function GET(
  _req: Request,
  context: { params: Promise<{ photoId: string }> },
) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { photoId } = await context.params;
  if (!UuidSchema.safeParse(photoId).success) {
    return NextResponse.json({ error: "ID screenshot tidak valid" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: photo, error: photoError } = await supabase
    .from("merchant_campaign_screenshots")
    .select("id, storage_path, mime_type, file_name")
    .eq("id", photoId)
    .maybeSingle();

  if (photoError) {
    return NextResponse.json({ error: photoError.message }, { status: 500 });
  }
  if (!photo) {
    return NextResponse.json(
      { error: "Screenshot tidak ditemukan" },
      { status: 404 },
    );
  }

  const admin = createAdminClient();
  const { data: blob, error: downloadError } = await admin.storage
    .from(BUCKET_NAME)
    .download(photo.storage_path);

  if (downloadError || !blob) {
    return NextResponse.json(
      { error: downloadError?.message ?? "File screenshot tidak ditemukan" },
      { status: 404 },
    );
  }

  const buffer = await blob.arrayBuffer();
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": photo.mime_type || "image/jpeg",
      "Cache-Control": "private, max-age=2592000, immutable",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
