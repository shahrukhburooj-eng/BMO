import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { DivisionWorkspaceClient } from "@/components/divisions/division-workspace-client";
import type {
  Department,
  Profile,
  Project,
  ProjectCategory,
  TaskStatusRecord,
} from "@/types/database";

export default async function MarketingPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  const [
    { data: allProjects },
    { data: tasks },
    { data: statuses },
    { data: categories },
    { data: departments },
    { data: team },
  ] = await Promise.all([
    supabase.from("projects").select("*").is("archived_at", null).order("created_at", { ascending: false }),
    supabase
      .from("tasks")
      .select(
        "*, status:task_statuses(*), project:projects(id, name, code), assignees:task_assignees(*, profile:profiles!task_assignees_user_id_fkey(id, full_name, avatar_url))"
      )
      .is("archived_at", null)
      .order("due_date", { ascending: true }),
    supabase.from("task_statuses").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("project_categories").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("departments").select("*").eq("is_active", true).order("name"),
    supabase.from("profiles").select("*, role:roles(*)").eq("status", "active").order("full_name"),
  ]);

  const marketingProjects = (allProjects ?? []).filter(
    (p: { division?: string }) => (p.division ?? "marketing") === "marketing"
  );
  const marketingTasks = (tasks ?? []).filter(
    (t: { division?: string }) => (t.division ?? "marketing") === "marketing"
  );

  return (
    <DivisionWorkspaceClient
      division="marketing"
      currentUser={profile}
      projects={marketingProjects}
      tasks={marketingTasks}
      allProjects={(allProjects as Project[]) ?? []}
      statuses={(statuses as TaskStatusRecord[]) ?? []}
      categories={(categories as ProjectCategory[]) ?? []}
      departments={(departments as Department[]) ?? []}
      teamMembers={(team as Profile[]) ?? []}
    />
  );
}
