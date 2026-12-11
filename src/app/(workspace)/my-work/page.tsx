import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { MyWorkClient } from "@/components/tasks/my-work-client";
import type { Profile, Project, TaskStatusRecord } from "@/types/database";

export default async function MyWorkPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  const [{ data: myLinks }, { data: projects }, { data: statuses }, { data: team }] =
    await Promise.all([
      supabase
        .from("task_assignees")
        .select("task_id")
        .eq("user_id", profile.id),
      supabase.from("projects").select("*").is("archived_at", null).order("name"),
      supabase.from("task_statuses").select("*").eq("is_active", true).order("sort_order"),
      supabase.from("profiles").select("*, role:roles(*)").eq("status", "active").order("full_name"),
    ]);

  const taskIds = (myLinks ?? []).map((l: { task_id: string }) => l.task_id);
  const { data: myTasks } = taskIds.length
    ? await supabase
        .from("tasks")
        .select(
          "*, status:task_statuses(*), project:projects(id, name, code), assignees:task_assignees(*, profile:profiles!task_assignees_user_id_fkey(id, full_name, avatar_url)), comments:task_comments(id), attachments:task_attachments(id)"
        )
        .in("id", taskIds)
        .is("archived_at", null)
        .order("due_date", { ascending: true })
    : { data: [] };

  return (
    <MyWorkClient
      currentUser={profile}
      myTasks={myTasks ?? []}
      projects={(projects as Project[]) ?? []}
      statuses={(statuses as TaskStatusRecord[]) ?? []}
      teamMembers={(team as Profile[]) ?? []}
    />
  );
}
