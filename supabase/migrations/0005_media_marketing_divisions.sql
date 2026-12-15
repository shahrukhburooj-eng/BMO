-- ============================================================================
-- BUROOJ WORKSPACE - MIGRATION 0005: MEDIA & MARKETING SEPARATE DIVISIONS
-- ============================================================================

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS division text NOT NULL DEFAULT 'marketing'
  CHECK (division IN ('media', 'marketing'));

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS division text NOT NULL DEFAULT 'marketing'
  CHECK (division IN ('media', 'marketing'));

CREATE INDEX IF NOT EXISTS idx_projects_division ON public.projects(organization_id, division) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_division ON public.tasks(organization_id, division) WHERE archived_at IS NULL;

-- Ensure Media and Marketing exist as two separate departments
DO $$
DECLARE
  org_id uuid;
BEGIN
  SELECT id INTO org_id FROM public.organizations WHERE slug = 'burooj-institute' LIMIT 1;
  IF org_id IS NOT NULL THEN
    INSERT INTO public.departments (organization_id, name, description) VALUES
      (org_id, 'Marketing', 'Campaigns, social media strategy, promotions, and digital outreach.'),
      (org_id, 'Media', 'Video production, recording, editing, graphic design, and media operations.')
    ON CONFLICT (organization_id, name) DO NOTHING;
  END IF;
END;
$$;
