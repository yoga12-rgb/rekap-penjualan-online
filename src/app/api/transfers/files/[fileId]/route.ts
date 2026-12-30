import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const BUCKET_NAME = "transfer-proof-files";
const UuidSchema = z.string().uuid();

export async function GET(
  _req: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { fileId } = await context.params;
  if (!UuidSchema.safeParse(fileId).success) {
    return NextResponse.json({ error: "ID file tidak valid" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: fileRow, error: fileError } = await supabase
    .from("transfer_proof_files")
    .select("id, storage_path, mime_type, file_name")
    .eq("id", fileId)
    .maybeSingle();

  if (fileError) {
    return NextResponse.json({ error: fileError.message }, { status: 500 });
  }
  if (!fileRow) {
    return NextResponse.json({ error: "File tidak ditemukan" }, { status: 404 });
  }

  const admin = createAdminClient();
  const { data: blob, error: downloadError } = await admin.storage
    .from(BUCKET_NAME)
    .download(fileRow.storage_path);

  if (downloadError || !blob) {
    return NextResponse.json(
      { error: downloadError?.message ?? "File tidak ditemukan di storage" },
      { status: 404 },
    );
  }

  const buffer = await blob.arrayBuffer();
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": fileRow.mime_type || "image/jpeg",
      "Cache-Control": "private, max-age=2592000, immutable",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
