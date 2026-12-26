import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import {
  resolveTikTokMediaServer,
  type TikTokMediaType,
} from "@/lib/tiktokEmbed";

const RequestSchema = z.object({
  logIds: z
    .array(z.string().uuid("ID catatan TikTok tidak valid"))
    .min(1, "Minimal 1 ID wajib dikirim")
    .max(6, "Maksimal 6 ID per permintaan"),
});

type LogEmbedRow = {
  id: string;
  video_url: string;
  tiktok_video_id: string | null;
  tiktok_media_type: TikTokMediaType | null;
};

export async function POST(req: Request) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (profile.role !== "super_admin" && profile.role !== "kasir") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Body JSON tidak valid" }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Payload tidak valid" },
      { status: 400 },
    );
  }

  const uniqueIds = Array.from(new Set(parsed.data.logIds));
  const admin = createAdminClient();
  const { data: rows, error: rowsError } = await admin
    .from("tiktok_content_logs")
    .select("id, video_url, tiktok_video_id, tiktok_media_type")
    .in("id", uniqueIds);

  if (rowsError) {
    return NextResponse.json({ error: rowsError.message }, { status: 500 });
  }

  const results: Record<
    string,
    { videoId: string | null; mediaType: TikTokMediaType | null }
  > = {};

  const missingRows: LogEmbedRow[] = [];
  for (const row of (rows ?? []) as LogEmbedRow[]) {
    if (row.tiktok_video_id) {
      results[row.id] = {
        videoId: row.tiktok_video_id,
        mediaType: row.tiktok_media_type ?? "video",
      };
    } else {
      missingRows.push(row);
    }
  }

  if (missingRows.length > 0) {
    await Promise.all(
      missingRows.map(async (row) => {
        const resolved = await resolveTikTokMediaServer(row.video_url);
        if (!resolved) {
          results[row.id] = { videoId: null, mediaType: null };
          return;
        }
        results[row.id] = {
          videoId: resolved.videoId,
          mediaType: resolved.mediaType,
        };
        try {
          await admin
            .from("tiktok_content_logs")
            .update({
              tiktok_video_id: resolved.videoId,
              tiktok_media_type: resolved.mediaType,
            })
            .eq("id", row.id);
        } catch {
          // Persist cache bersifat best-effort; hasil tetap dikembalikan ke client.
        }
      }),
    );
  }

  return NextResponse.json(
    { results },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
