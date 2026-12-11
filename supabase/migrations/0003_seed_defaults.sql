-- ============================================================================
-- BUROOJ WORKSPACE - MIGRATION 0003: DEFAULT ORGANIZATION, ROLES, STATUSES
-- ============================================================================

DO $$
DECLARE
  org_id uuid;
BEGIN
  -- 1. Create Burooj Institute organization
  INSERT INTO public.organizations (name, slug, timezone, settings)
  VALUES (
    'Burooj Institute',
    'burooj-institute',
    'Asia/Karachi',
    '{"department": "Marketing & Media", "allow_public_signup": false}'::jsonb
  )
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO org_id;

  -- 2. Seed Roles
  INSERT INTO public.roles (organization_id, slug, name, description, permissions) VALUES
    (org_id, 'owner_admin', 'Owner / Admin', 'Full system access, team invites, integrations, deletion and reports.', '{"all": true}'::jsonb),
    (org_id, 'manager', 'Marketing & Media Manager', 'Manages projects, tasks, assignments, approvals, department requests and reports.', '{"projects": true, "tasks": true, "assign": true, "approve": true, "requests": true, "reports": true}'::jsonb),
    (org_id, 'social_media_executive', 'Social Media Executive', 'Creates tasks, assigns designers/editors, uploads briefs, reviews and submits for manager approval.', '{"tasks": true, "assign_creative": true, "review": true}'::jsonb),
    (org_id, 'designer', 'Graphic Designer', 'Works on assigned design tasks, uploads assets, logs time and submits for review.', '{"own_tasks": true, "upload": true, "time": true}'::jsonb),
    (org_id, 'video_editor', 'Video Editor', 'Works on assigned video editing tasks, uploads reels/videos, logs time and submits for review.', '{"own_tasks": true, "upload": true, "time": true}'::jsonb),
    (org_id, 'department_user', 'Internal Department User', 'Submits and tracks creative requests for their department only.', '{"department_requests": true}'::jsonb)
  ON CONFLICT (organization_id, slug) DO NOTHING;

  -- 3. Seed Departments
  INSERT INTO public.departments (organization_id, name, description) VALUES
    (org_id, 'Marketing & Media', 'Core creative, design, video editing and social media operations.'),
    (org_id, 'Dawah & Outreach', 'Public lectures, campaigns and community outreach.'),
    (org_id, 'Academics & Courses', 'Dawra, Alim/Alimah programs and structured classes.'),
    (org_id, 'Events & Operations', 'Live events, seminars and conferences.'),
    (org_id, 'Youth & Community', 'Youth programs and student initiatives.'),
    (org_id, 'Administration', 'Executive leadership and institute administration.')
  ON CONFLICT (organization_id, name) DO NOTHING;

  -- 4. Seed Project Categories
  INSERT INTO public.project_categories (organization_id, name, color, sort_order) VALUES
    (org_id, 'Social Media Campaign', '#6366f1', 1),
    (org_id, 'Event Coverage', '#0ea5e9', 2),
    (org_id, 'Educational Video', '#10b981', 3),
    (org_id, 'Dawra', '#8b5cf6', 4),
    (org_id, 'Class Recording', '#f59e0b', 5),
    (org_id, 'Graphic Design', '#ec4899', 6),
    (org_id, 'Internal Department Request', '#14b8a6', 7),
    (org_id, 'Marketing Campaign', '#ef4444', 8),
    (org_id, 'Other', '#64748b', 9)
  ON CONFLICT (organization_id, name) DO NOTHING;

  -- 5. Seed Default Task Statuses (7 columns)
  INSERT INTO public.task_statuses (organization_id, slug, name, color, sort_order, is_terminal, is_default) VALUES
    (org_id, 'pending', 'Pending', '#94a3b8', 1, false, true),
    (org_id, 'to_do', 'To Do', '#64748b', 2, false, false),
    (org_id, 'in_progress', 'In Progress', '#3b82f6', 3, false, false),
    (org_id, 'under_review', 'Under Review', '#8b5cf6', 4, false, false),
    (org_id, 'revision_required', 'Revision Required', '#f59e0b', 5, false, false),
    (org_id, 'blocked', 'Blocked', '#ef4444', 6, false, false),
    (org_id, 'completed', 'Completed', '#10b981', 7, true, false)
  ON CONFLICT (organization_id, slug) DO NOTHING;

  -- 6. Seed an initial secure Department Request Portal link
  INSERT INTO public.request_portal_tokens (organization_id, label, token, is_active)
  VALUES (org_id, 'General Burooj Departments Portal', 'burooj-dept-intake-2026', true)
  ON CONFLICT (token) DO NOTHING;
END;
$$;
