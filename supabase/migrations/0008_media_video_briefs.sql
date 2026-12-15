-- ============================================================================
-- BUROOJ WORKSPACE - MIGRATION 0008: LONG-FORM EDITING & THUMBNAIL BRIEFS
-- ============================================================================

ALTER TABLE public.media_videos
  ADD COLUMN IF NOT EXISTS long_edit_brief text,
  ADD COLUMN IF NOT EXISTS long_edit_due_date date,
  ADD COLUMN IF NOT EXISTS long_thumbnail_text text,
  ADD COLUMN IF NOT EXISTS long_thumbnail_brief text,
  ADD COLUMN IF NOT EXISTS long_thumbnail_due_date date;

NOTIFY pgrst, 'reload schema';
