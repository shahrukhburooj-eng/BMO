import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";
import { isManagerOrAdmin } from "@/lib/permissions/rbac";
import { TasksClient } from "@/components/tasks/tasks-client";
import type { Profile, Project, TaskStatusRecord } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; taskId?: string }>;
}) {
  const { q, taskId } = await searchParams;
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  // Managers & Owner/Admin read all org tasks (including standalone tasks with project_id = NULL)
  const db = isManagerOrAdmin(profile) ? await getWriteClient() : await createClient();
  const [{ data: tasks }, { data: projects }, { data: statuses }, { data: team }] =
    await Promise.all([
      db
        .from("tasks")
        .select(
          "*, status:task_statuses(*), project:projects(id, name, code), assignees:task_assignees(*, profile:profiles!task_assignees_user_id_fkey(id, full_name, avatar_url)), comments:task_comments(id), attachments:task_attachments(id)"
        )
        .eq("organization_id", profile.organization_id)
        .is("archived_at", null)
        .order("created_at", { ascending: false }),
      db
        .from("projects")
        .select("*")
        .eq("organization_id", profile.organization_id)
        .is("archived_at", null)
        .order("name"),
      db
        .from("task_statuses")
        .select("*")
        .eq("organization_id", profile.organization_id)
        .eq("is_active", true)
        .order("sort_order"),
      db
        .from("profiles")
        .select("*, role:roles(*)")
        .eq("organization_id", profile.organization_id)
        .eq("status", "active")
        .order("full_name"),
    ]);

  return (
    <TasksClient
      currentUser={profile}
      initialTasks={tasks ?? []}
      projects={(projects as Project[]) ?? []}
      statuses={(statuses as TaskStatusRecord[]) ?? []}
      teamMembers={(team as Profile[]) ?? []}
      initialSearch={q ?? ""}
      initialTaskId={taskId ?? null}
    />
  );
}
