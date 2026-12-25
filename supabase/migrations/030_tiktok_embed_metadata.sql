-- Cache metadata embed TikTok agar halaman Recent Update langsung memutar video
-- tanpa perlu berulang kali resolve short link vt.tiktok.com ke server TikTok.

ALTER TABLE public.tiktok_content_logs
  ADD COLUMN IF NOT EXISTS tiktok_video_id text,
  ADD COLUMN IF NOT EXISTS tiktok_media_type text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tiktok_content_logs_media_type_check'
      AND conrelid = 'public.tiktok_content_logs'::regclass
  ) THEN
    ALTER TABLE public.tiktok_content_logs
      ADD CONSTRAINT tiktok_content_logs_media_type_check
      CHECK (
        tiktok_media_type IS NULL
        OR tiktok_media_type IN ('video', 'photo')
      );
  END IF;
END $$;
