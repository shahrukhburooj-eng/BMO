import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { KanbanBoard } from "@/components/kanban/kanban-board";
import type { Profile, Project, TaskStatusRecord } from "@/types/database";

export default async function KanbanPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  const [{ data: tasks }, { data: projects }, { data: statuses }, { data: team }] =
    await Promise.all([
      supabase
        .from("tasks")
        .select(
          "*, status:task_statuses(*), project:projects(id, name, code), assignees:task_assignees(*, profile:profiles!task_assignees_user_id_fkey(id, full_name, avatar_url)), comments:task_comments(id), attachments:task_attachments(id)"
        )
        .is("archived_at", null)
        .order("position", { ascending: true }),
      supabase.from("projects").select("*").is("archived_at", null).order("name"),
      supabase.from("task_statuses").select("*").eq("is_active", true).order("sort_order"),
      supabase.from("profiles").select("*, role:roles(*)").eq("status", "active").order("full_name"),
    ]);

  return (
    <KanbanBoard
      currentUser={profile}
      initialTasks={tasks ?? []}
      projects={(projects as Project[]) ?? []}
      statuses={(statuses as TaskStatusRecord[]) ?? []}
      teamMembers={(team as Profile[]) ?? []}
    />
  );
}
