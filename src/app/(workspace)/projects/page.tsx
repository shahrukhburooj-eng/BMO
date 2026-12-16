import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { ProjectsClient } from "@/components/projects/projects-client";
import { resolveFormConfig } from "@/lib/forms/form-config";
import type { Department, Profile, ProjectCategory } from "@/types/database";

export default async function ProjectsPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  const [
    { data: projects },
    { data: categories },
    { data: departments },
    { data: team },
    { data: org },
  ] = await Promise.all([
    supabase
      .from("projects")
      .select(
        "*, category:project_categories(*), owner:profiles!projects_owner_id_fkey(id, full_name, avatar_url), department:departments(id, name), tasks(id, status:task_statuses(is_terminal), archived_at)"
      )
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("project_categories")
      .select("*")
      .eq("is_active", true)
      .order("sort_order"),
    supabase.from("departments").select("*").eq("is_active", true).order("name"),
    supabase
      .from("profiles")
      .select("*, role:roles(*)")
      .eq("status", "active")
      .order("full_name"),
    supabase
      .from("organizations")
      .select("settings")
      .eq("id", profile.organization_id)
      .single(),
  ]);

  const formConfig = resolveFormConfig(
    (org?.settings as Record<string, unknown> | null) ?? null
  );

  return (
    <ProjectsClient
      currentUser={profile}
      initialProjects={projects ?? []}
      categories={(categories as ProjectCategory[]) ?? []}
      departments={(departments as Department[]) ?? []}
      teamMembers={(team as Profile[]) ?? []}
      projectFormFields={formConfig.projectForm}
    />
  );
}
