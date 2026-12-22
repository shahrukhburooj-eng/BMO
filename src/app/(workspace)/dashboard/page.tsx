import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { isDepartmentUser } from "@/lib/permissions/rbac";
import { DashboardClient } from "@/components/dashboard/dashboard-client";
import type { Department, Profile, TaskStatusRecord } from "@/types/database";

export default async function DashboardPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (isDepartmentUser(profile)) redirect("/requests");

  const supabase = await createClient();
  const [
    { data: projects },
    { data: tasks },
    { data: statuses },
    { data: team },
    { data: departments },
    { data: activity },
  ] = await Promise.all([
    supabase.from("projects").select("*").is("archived_at", null),
    supabase
      .from("tasks")
      .select(
        "*, status:task_statuses(*), assignees:task_assignees(user_id, is_completed)"
      )
      .is("archived_at", null),
    supabase.from("task_statuses").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("profiles").select("*, role:roles(*)").eq("status", "active").order("full_name"),
    supabase.from("departments").select("*").eq("is_active", true).order("name"),
    supabase
      .from("activity_logs")
      .select("*, actor:profiles(full_name)")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const internalTeam = ((team as Profile[]) ?? []).filter(
    (m) => m.role?.slug !== "department_user"
  );

  return (
    <DashboardClient
      currentUser={profile}
      projects={projects ?? []}
      tasks={tasks ?? []}
      statuses={(statuses as TaskStatusRecord[]) ?? []}
      teamMembers={internalTeam}
      departments={(departments as Department[]) ?? []}
      recentActivity={activity ?? []}
    />
  );
}
