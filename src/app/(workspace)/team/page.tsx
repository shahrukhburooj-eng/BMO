import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { TeamClient } from "@/components/team/team-client";
import type { Department, Profile, Role } from "@/types/database";

export default async function TeamPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  const [{ data: members }, { data: roles }, { data: departments }, { data: tasks }] =
    await Promise.all([
      supabase.from("profiles").select("*, role:roles(*), department:departments(*)").order("full_name"),
      supabase.from("roles").select("*").order("name"),
      supabase.from("departments").select("*").eq("is_active", true).order("name"),
      supabase
        .from("tasks")
        .select("id, estimated_hours, status:task_statuses(is_terminal), assignees:task_assignees(user_id)")
        .is("archived_at", null),
    ]);

  return (
    <TeamClient
      currentUser={profile}
      members={(members as Profile[]) ?? []}
      roles={(roles as Role[]) ?? []}
      departments={(departments as Department[]) ?? []}
      tasks={tasks ?? []}
    />
  );
}
