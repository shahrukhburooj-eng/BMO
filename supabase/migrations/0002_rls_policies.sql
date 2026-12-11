-- ============================================================================
-- BUROOJ WORKSPACE - MIGRATION 0002: ROW LEVEL SECURITY & STORAGE POLICIES
-- ============================================================================

-- Helper functions (SECURITY DEFINER to avoid recursive RLS lookups)
CREATE OR REPLACE FUNCTION public.current_user_org_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT organization_id FROM public.profiles WHERE id = auth.uid() AND status = 'active' LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_user_role_slug()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.slug
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = auth.uid() AND p.status = 'active'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role_slug() = 'owner_admin';
$$;

CREATE OR REPLACE FUNCTION public.is_manager_or_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role_slug() IN ('owner_admin', 'manager');
$$;

CREATE OR REPLACE FUNCTION public.is_internal_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role_slug() IN (
    'owner_admin', 'manager', 'social_media_executive', 'designer', 'video_editor'
  );
$$;

CREATE OR REPLACE FUNCTION public.can_assign_tasks()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN public.roles r ON r.id = p.role_id
    WHERE p.id = auth.uid()
      AND p.status = 'active'
      AND (r.slug IN ('owner_admin', 'manager', 'social_media_executive') OR p.can_assign_tasks = true)
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_task(p_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.is_manager_or_admin()
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = p_task_id
        AND t.organization_id = public.current_user_org_id()
        AND (
          t.created_by = auth.uid()
          OR t.owner_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.task_assignees ta
            WHERE ta.task_id = t.id AND ta.user_id = auth.uid()
          )
          OR EXISTS (
            SELECT 1 FROM public.project_members pm
            WHERE pm.project_id = t.project_id
              AND pm.user_id = auth.uid()
              AND public.current_user_role_slug() = 'social_media_executive'
          )
        )
    );
$$;

-- Enable RLS on every table
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_assignees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.department_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.request_portal_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- ORGANIZATIONS
CREATE POLICY org_select ON public.organizations FOR SELECT USING (id = public.current_user_org_id());
CREATE POLICY org_update ON public.organizations FOR UPDATE USING (id = public.current_user_org_id() AND public.is_admin());

-- ROLES
CREATE POLICY roles_select ON public.roles FOR SELECT USING (organization_id = public.current_user_org_id());
CREATE POLICY roles_manage ON public.roles FOR ALL USING (organization_id = public.current_user_org_id() AND public.is_admin());

-- DEPARTMENTS
CREATE POLICY departments_select ON public.departments FOR SELECT USING (organization_id = public.current_user_org_id());
CREATE POLICY departments_manage ON public.departments FOR ALL USING (organization_id = public.current_user_org_id() AND public.is_manager_or_admin());

-- PROFILES
CREATE POLICY profiles_select ON public.profiles FOR SELECT USING (
  organization_id = public.current_user_org_id()
  AND (public.is_internal_staff() OR id = auth.uid())
);
CREATE POLICY profiles_update_self ON public.profiles FOR UPDATE USING (id = auth.uid());
CREATE POLICY profiles_manage_admin ON public.profiles FOR ALL USING (
  organization_id = public.current_user_org_id() AND public.is_admin()
);

-- INVITATIONS
CREATE POLICY invitations_admin ON public.invitations FOR ALL USING (
  organization_id = public.current_user_org_id() AND public.is_admin()
);

-- PROJECT CATEGORIES & TASK STATUSES
CREATE POLICY categories_select ON public.project_categories FOR SELECT USING (organization_id = public.current_user_org_id());
CREATE POLICY categories_manage ON public.project_categories FOR ALL USING (organization_id = public.current_user_org_id() AND public.is_manager_or_admin());

CREATE POLICY statuses_select ON public.task_statuses FOR SELECT USING (organization_id = public.current_user_org_id());
CREATE POLICY statuses_manage ON public.task_statuses FOR ALL USING (organization_id = public.current_user_org_id() AND public.is_manager_or_admin());

-- PROJECTS
CREATE POLICY projects_select ON public.projects FOR SELECT USING (
  organization_id = public.current_user_org_id()
  AND public.is_internal_staff()
  AND (
    public.is_manager_or_admin()
    OR owner_id = auth.uid()
    OR created_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.project_members pm WHERE pm.project_id = id AND pm.user_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      JOIN public.task_assignees ta ON ta.task_id = t.id
      WHERE t.project_id = projects.id AND ta.user_id = auth.uid()
    )
  )
);
CREATE POLICY projects_insert ON public.projects FOR INSERT WITH CHECK (
  organization_id = public.current_user_org_id()
  AND (
    public.is_manager_or_admin()
    OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND can_create_projects = true)
  )
);
CREATE POLICY projects_update ON public.projects FOR UPDATE USING (
  organization_id = public.current_user_org_id()
  AND (public.is_manager_or_admin() OR owner_id = auth.uid())
);
CREATE POLICY projects_delete ON public.projects FOR DELETE USING (
  organization_id = public.current_user_org_id() AND public.is_admin()
);

-- PROJECT MEMBERS
CREATE POLICY project_members_select ON public.project_members FOR SELECT USING (public.is_internal_staff());
CREATE POLICY project_members_manage ON public.project_members FOR ALL USING (public.is_manager_or_admin());

-- TASKS
CREATE POLICY tasks_select ON public.tasks FOR SELECT USING (public.can_access_task(id));
CREATE POLICY tasks_insert ON public.tasks FOR INSERT WITH CHECK (
  organization_id = public.current_user_org_id()
  AND public.can_assign_tasks()
);
CREATE POLICY tasks_update ON public.tasks FOR UPDATE USING (public.can_access_task(id));
CREATE POLICY tasks_delete ON public.tasks FOR DELETE USING (
  organization_id = public.current_user_org_id() AND public.is_admin()
);

-- TASK ASSIGNEES
CREATE POLICY task_assignees_select ON public.task_assignees FOR SELECT USING (public.can_access_task(task_id));
CREATE POLICY task_assignees_insert ON public.task_assignees FOR INSERT WITH CHECK (public.can_assign_tasks());
CREATE POLICY task_assignees_update ON public.task_assignees FOR UPDATE USING (
  public.can_assign_tasks() OR user_id = auth.uid()
);
CREATE POLICY task_assignees_delete ON public.task_assignees FOR DELETE USING (public.can_assign_tasks());

-- TASK CHECKLISTS & DEPENDENCIES
CREATE POLICY checklists_all ON public.task_checklists FOR ALL USING (public.can_access_task(task_id));
CREATE POLICY dependencies_select ON public.task_dependencies FOR SELECT USING (public.can_access_task(task_id));
CREATE POLICY dependencies_manage ON public.task_dependencies FOR ALL USING (public.can_assign_tasks());

-- TASK COMMENTS
CREATE POLICY comments_select ON public.task_comments FOR SELECT USING (public.can_access_task(task_id));
CREATE POLICY comments_insert ON public.task_comments FOR INSERT WITH CHECK (
  public.can_access_task(task_id) AND author_id = auth.uid()
);
CREATE POLICY comments_update ON public.task_comments FOR UPDATE USING (
  author_id = auth.uid() OR public.is_manager_or_admin()
);

-- ATTACHMENTS
CREATE POLICY task_attachments_all ON public.task_attachments FOR ALL USING (public.can_access_task(task_id));
CREATE POLICY project_attachments_select ON public.project_attachments FOR SELECT USING (public.is_internal_staff());
CREATE POLICY project_attachments_manage ON public.project_attachments FOR ALL USING (public.can_assign_tasks());

-- DEPARTMENT REQUESTS
CREATE POLICY dept_requests_select ON public.department_requests FOR SELECT USING (
  organization_id = public.current_user_org_id()
  AND (
    public.is_manager_or_admin()
    OR requester_user_id = auth.uid()
    OR (
      public.current_user_role_slug() = 'department_user'
      AND department_id = (SELECT department_id FROM public.profiles WHERE id = auth.uid())
    )
  )
);
CREATE POLICY dept_requests_insert ON public.department_requests FOR INSERT WITH CHECK (
  organization_id = public.current_user_org_id()
);
CREATE POLICY dept_requests_update ON public.department_requests FOR UPDATE USING (
  organization_id = public.current_user_org_id() AND public.is_manager_or_admin()
);

-- REQUEST PORTAL TOKENS
CREATE POLICY portal_tokens_manage ON public.request_portal_tokens FOR ALL USING (
  organization_id = public.current_user_org_id() AND public.is_manager_or_admin()
);

-- TIME ENTRIES
CREATE POLICY time_entries_select ON public.time_entries FOR SELECT USING (
  organization_id = public.current_user_org_id()
  AND (public.is_manager_or_admin() OR user_id = auth.uid())
);
CREATE POLICY time_entries_insert ON public.time_entries FOR INSERT WITH CHECK (
  organization_id = public.current_user_org_id()
  AND user_id = auth.uid()
  AND public.can_access_task(task_id)
);
CREATE POLICY time_entries_update ON public.time_entries FOR UPDATE USING (
  user_id = auth.uid() OR public.is_manager_or_admin()
);
CREATE POLICY time_entries_delete ON public.time_entries FOR DELETE USING (
  user_id = auth.uid() OR public.is_admin()
);

-- NOTIFICATIONS & PREFERENCES
CREATE POLICY notifications_select ON public.notifications FOR SELECT USING (user_id = auth.uid());
CREATE POLICY notifications_update ON public.notifications FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY notifications_insert ON public.notifications FOR INSERT WITH CHECK (
  organization_id = public.current_user_org_id() AND public.is_internal_staff()
);

CREATE POLICY notif_prefs_self ON public.notification_preferences FOR ALL USING (user_id = auth.uid());

-- ACTIVITY LOGS (Append-only audit trail)
CREATE POLICY activity_select ON public.activity_logs FOR SELECT USING (
  organization_id = public.current_user_org_id()
  AND (public.is_manager_or_admin() OR actor_id = auth.uid())
);
CREATE POLICY activity_insert ON public.activity_logs FOR INSERT WITH CHECK (
  organization_id = public.current_user_org_id()
);

-- ============================================================================
-- PRIVATE SUPABASE STORAGE BUCKET
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('workspace-files', 'workspace-files', false, 524288000)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated internal upload"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'workspace-files');

CREATE POLICY "Authenticated internal read"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'workspace-files');

CREATE POLICY "Admin or owner delete"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'workspace-files' AND (owner = auth.uid() OR public.is_admin()));
