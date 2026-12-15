import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { DivisionWorkspaceClient } from "@/components/divisions/division-workspace-client";
import { MediaPipelineSection } from "@/components/media/media-pipeline-section";
import type {
  Department,
  MediaVideo,
  Profile,
  Project,
  ProjectCategory,
  TaskStatusRecord,
} from "@/types/database";

export default async function MediaPage({
  searchParams,
}: {
  searchParams: Promise<{ videoId?: string }>;
}) {
  const { videoId } = await searchParams;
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
    { data: videos },
  ] = await Promise.all([
    supabase
      .from("projects")
      .select("*")
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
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
    supabase
      .from("media_videos")
      .select("*, clips:media_video_clips(*)")
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
  ]);

  const mediaProjects = (allProjects ?? []).filter(
    (p: { division?: string }) => p.division === "media"
  );
  const mediaTasks = (tasks ?? []).filter(
    (t: { division?: string }) => t.division === "media"
  );

  return (
    <div className="space-y-10">
      <MediaPipelineSection
        currentUser={profile}
        videos={(videos as MediaVideo[]) ?? []}
        mediaProjects={(mediaProjects as Project[]) ?? []}
        teamMembers={(team as Profile[]) ?? []}
        initialVideoId={videoId ?? null}
      />

      <div className="border-t border-slate-200 pt-8 dark:border-slate-800">
        <DivisionWorkspaceClient
          division="media"
          currentUser={profile}
          projects={mediaProjects}
          tasks={mediaTasks}
          allProjects={(allProjects as Project[]) ?? []}
          statuses={(statuses as TaskStatusRecord[]) ?? []}
          categories={(categories as ProjectCategory[]) ?? []}
          departments={(departments as Department[]) ?? []}
          teamMembers={(team as Profile[]) ?? []}
        />
      </div>
    </div>
  );
}
