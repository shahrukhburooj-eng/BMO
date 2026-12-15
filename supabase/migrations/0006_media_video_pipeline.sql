-- ============================================================================
-- BUROOJ WORKSPACE - MIGRATION 0006: LONG-FORM MEDIA VIDEO PRODUCTION PIPELINE
-- ============================================================================

CREATE SEQUENCE IF NOT EXISTS public.media_video_seq START 100;

-- 1. MEDIA VIDEOS (6-Stage Long-Form Video Production Tracking)
CREATE TABLE IF NOT EXISTS public.media_videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  video_code text NOT NULL DEFAULT ('VID-' || nextval('public.media_video_seq')::text),
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  title text NOT NULL,
  video_type text NOT NULL DEFAULT 'Class' CHECK (video_type IN (
    'Class', 'Dawra', 'Jummah Khutbah', 'Lecture', 'Podcast', 'Event', 'Other'
  )),
  speaker_name text,
  recording_date date,
  stage text NOT NULL DEFAULT 'recording' CHECK (stage IN (
    'recording',
    'long_editing',
    'censor_review',
    'clipping_briefs',
    'reel_production',
    'ready_for_posting',
    'published'
  )),

  -- Stage 1: Cameraman Handoff Sheet
  cameraman_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  video_quality text CHECK (video_quality IS NULL OR video_quality IN ('Excellent', 'Good', 'Average', 'Issue Reported')),
  audio_quality text CHECK (audio_quality IS NULL OR audio_quality IN ('Excellent', 'Good', 'Average', 'Issue Reported')),
  footage_location text,
  footage_editor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  recording_notes text,

  -- Stage 2: Long-Form Video Editing
  long_editor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  edited_video_url text,
  long_edit_completed_at timestamptz,

  -- Stage 3: Censor Review (Optional)
  censor_required boolean NOT NULL DEFAULT true,
  censor_reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  censor_status text NOT NULL DEFAULT 'pending' CHECK (censor_status IN (
    'not_needed', 'pending', 'approved', 'revision_required'
  )),
  censor_notes text,
  censored_at timestamptz,

  -- Stage 4: Clipping Lead
  clipper_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,

  -- Stage 6: Long Video Publishing
  publisher_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  final_published_url text,
  published_at timestamptz,

  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, video_code)
);

-- 2. MEDIA VIDEO CLIPS (Dynamic "Add More Briefs" — 10-25+ Reels per Long Video)
CREATE TABLE IF NOT EXISTS public.media_video_clips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  video_id uuid NOT NULL REFERENCES public.media_videos(id) ON DELETE CASCADE,
  clip_number integer NOT NULL DEFAULT 1,
  title text NOT NULL,
  start_timestamp text,
  end_timestamp text,
  brief_notes text,
  thumbnail_text text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,

  -- Per-clip assignments
  editor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  designer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  publisher_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,

  -- Linked tasks in My Work / All Tasks
  editor_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  designer_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  publisher_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,

  -- Stage 5 & 6: Production, Manager Approval & Posting
  clip_status text NOT NULL DEFAULT 'brief_ready' CHECK (clip_status IN (
    'brief_ready',
    'editing',
    'manager_review',
    'revision_required',
    'approved',
    'ready_for_posting',
    'published'
  )),
  thumbnail_status text NOT NULL DEFAULT 'pending' CHECK (thumbnail_status IN (
    'pending', 'in_progress', 'approved'
  )),
  edited_reel_url text,
  thumbnail_url text,
  manager_approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  manager_approved_at timestamptz,
  manager_feedback text,
  posted_platform text,
  posted_url text,
  posted_at timestamptz,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_media_videos_org_stage ON public.media_videos(organization_id, stage) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_media_videos_censor ON public.media_videos(organization_id, censor_status) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_media_video_clips_video ON public.media_video_clips(video_id, clip_number);
CREATE INDEX IF NOT EXISTS idx_media_video_clips_org_status ON public.media_video_clips(organization_id, clip_status);
CREATE INDEX IF NOT EXISTS idx_media_video_clips_creator ON public.media_video_clips(created_by);

-- Updated_at triggers
DROP TRIGGER IF EXISTS trg_media_videos_updated_at ON public.media_videos;
CREATE TRIGGER trg_media_videos_updated_at
  BEFORE UPDATE ON public.media_videos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_media_video_clips_updated_at ON public.media_video_clips;
CREATE TRIGGER trg_media_video_clips_updated_at
  BEFORE UPDATE ON public.media_video_clips
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS & Grants
ALTER TABLE public.media_videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_video_clips ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS media_videos_select ON public.media_videos;
CREATE POLICY media_videos_select ON public.media_videos FOR SELECT USING (
  organization_id = public.current_user_org_id() AND public.is_internal_staff()
);
DROP POLICY IF EXISTS media_videos_manage ON public.media_videos;
CREATE POLICY media_videos_manage ON public.media_videos FOR ALL USING (
  organization_id = public.current_user_org_id() AND public.is_internal_staff()
);

DROP POLICY IF EXISTS media_video_clips_select ON public.media_video_clips;
CREATE POLICY media_video_clips_select ON public.media_video_clips FOR SELECT USING (
  organization_id = public.current_user_org_id() AND public.is_internal_staff()
);
DROP POLICY IF EXISTS media_video_clips_manage ON public.media_video_clips;
CREATE POLICY media_video_clips_manage ON public.media_video_clips FOR ALL USING (
  organization_id = public.current_user_org_id() AND public.is_internal_staff()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.media_videos, public.media_video_clips TO authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.media_video_seq TO authenticated, service_role;
