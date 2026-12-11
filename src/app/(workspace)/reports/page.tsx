import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { ReportsClient } from "@/components/reports/reports-client";
import type { Department, Profile } from "@/types/database";

export default async function ReportsPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  const [{ data: projects }, { data: tasks }, { data: requests }, { data: team }, { data: departments }] =
    await Promise.all([
      supabase.from("projects").select("*").is("archived_at", null),
      supabase
        .from("tasks")
        .select(
          "*, status:task_statuses(*), project:projects(id, name), assignees:task_assignees(user_id)"
        )
        .is("archived_at", null),
      supabase.from("department_requests").select("*"),
      supabase.from("profiles").select("*, role:roles(*)").eq("status", "active").order("full_name"),
      supabase.from("departments").select("*").eq("is_active", true).order("name"),
    ]);

  return (
    <ReportsClient
      currentUser={profile}
      projects={projects ?? []}
      tasks={tasks ?? []}
      requests={requests ?? []}
      teamMembers={(team as Profile[]) ?? []}
      departments={(departments as Department[]) ?? []}
    />
  );
}
