-- ============================================================================
-- BUROOJ WORKSPACE - MIGRATION 0007: MEDIA PIPELINE V2
-- Adds handover_date, long-form thumbnail designer & URL, post captions,
-- and linked long-video publisher task tracking.
-- ============================================================================

ALTER TABLE public.media_videos
  ADD COLUMN IF NOT EXISTS handover_date date,
  ADD COLUMN IF NOT EXISTS long_thumbnail_designer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS long_thumbnail_url text,
  ADD COLUMN IF NOT EXISTS long_thumbnail_status text NOT NULL DEFAULT 'pending'
    CHECK (long_thumbnail_status IN ('pending', 'in_progress', 'approved')),
  ADD COLUMN IF NOT EXISTS long_publisher_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS post_caption text;

ALTER TABLE public.media_video_clips
  ADD COLUMN IF NOT EXISTS post_caption text;

NOTIFY pgrst, 'reload schema';
