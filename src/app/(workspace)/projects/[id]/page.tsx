import { notFound, redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { ProjectDetailClient } from "@/components/projects/project-detail-client";
import type { Profile, Project, TaskStatusRecord } from "@/types/database";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  const [
    { data: project },
    { data: tasks },
    { data: attachments },
    { data: activity },
    { data: statuses },
    { data: team },
    { data: allProjects },
  ] = await Promise.all([
    supabase
      .from("projects")
      .select(
        "*, category:project_categories(*), owner:profiles!projects_owner_id_fkey(id, full_name, avatar_url), department:departments(id, name)"
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("tasks")
      .select(
        "*, status:task_statuses(*), assignees:task_assignees(*, profile:profiles!task_assignees_user_id_fkey(id, full_name, avatar_url))"
      )
      .eq("project_id", id)
      .is("archived_at", null)
      .order("due_date", { ascending: true }),
    supabase
      .from("project_attachments")
      .select("*")
      .eq("project_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("activity_logs")
      .select("*, actor:profiles(id, full_name)")
      .eq("entity_type", "project")
      .eq("entity_id", id)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase.from("task_statuses").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("profiles").select("*, role:roles(*)").eq("status", "active").order("full_name"),
    supabase.from("projects").select("*").is("archived_at", null).order("name"),
  ]);

  if (!project) notFound();

  return (
    <ProjectDetailClient
      currentUser={profile}
      project={project}
      tasks={tasks ?? []}
      attachments={attachments ?? []}
      activity={activity ?? []}
      statuses={(statuses as TaskStatusRecord[]) ?? []}
      teamMembers={(team as Profile[]) ?? []}
      allProjects={(allProjects as Project[]) ?? []}
    />
  );
}
