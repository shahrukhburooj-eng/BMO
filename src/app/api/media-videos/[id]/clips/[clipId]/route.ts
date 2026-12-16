import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";
import { isManagerOrAdmin } from "@/lib/permissions/rbac";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; clipId: string }> }
) {
  try {
    const { id: videoId, clipId } = await context.params;
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const supabase = await getWriteClient();

    const [{ data: video }, { data: clip }] = await Promise.all([
      supabase
        .from("media_videos")
        .select("id, video_code, title, project_id, edited_video_url")
        .eq("id", videoId)
        .eq("organization_id", profile.organization_id)
        .maybeSingle(),
      supabase
        .from("media_video_clips")
        .select("*")
        .eq("id", clipId)
        .eq("video_id", videoId)
        .eq("organization_id", profile.organization_id)
        .maybeSingle(),
    ]);

    if (!video || !clip) {
      return NextResponse.json({ error: "Clip not found" }, { status: 404 });
    }

    const manager = isManagerOrAdmin(profile);
    const updates: Record<string, unknown> = {};

    for (const key of [
      "title",
      "start_timestamp",
      "end_timestamp",
      "brief_notes",
      "thumbnail_text",
      "editor_id",
      "designer_id",
      "publisher_id",
      "clip_status",
      "thumbnail_status",
      "edited_reel_url",
      "thumbnail_url",
      "manager_feedback",
      "posted_platform",
      "posted_url",
      "post_caption",
    ]) {
      if (key in body) updates[key] = body[key];
    }

    // Only managers/admins can assign editor/designer/publisher or approve clips
    if (
      !manager &&
      ("editor_id" in updates ||
        "designer_id" in updates ||
        "publisher_id" in updates ||
        updates.clip_status === "approved" ||
        updates.clip_status === "ready_for_posting" ||
        updates.clip_status === "revision_required")
    ) {
      return NextResponse.json(
        { error: "Only Owner / Admin or Manager can assign or approve clips" },
        { status: 403 }
      );
    }

    if (
      updates.clip_status === "published" &&
      !manager &&
      clip.publisher_id !== profile.id &&
      profile.role?.slug !== "social_media_executive"
    ) {
      return NextResponse.json(
        { error: "Only the assigned Publisher (Social Media), Manager, or Owner can mark a reel Published" },
        { status: 403 }
      );
    }

    if (updates.clip_status === "approved" || updates.clip_status === "ready_for_posting") {
      updates.manager_approved_by = profile.id;
      updates.manager_approved_at = new Date().toISOString();
    }
    if (updates.clip_status === "published") {
      updates.posted_at = new Date().toISOString();
    }

    // Helper to auto-create linked My Work task for Editor / Designer / Publisher
    async function syncMyWorkTask(
      assigneeId: string,
      roleLabel: string,
      category: string,
      desc: string
    ) {
      const { data: defaultStatus } = await supabase
        .from("task_statuses")
        .select("id")
        .eq("organization_id", profile!.organization_id)
        .eq("is_default", true)
        .limit(1)
        .single();
      if (!defaultStatus?.id) return null;

      const { data: task } = await supabase
        .from("tasks")
        .insert({
          organization_id: profile!.organization_id,
          project_id: video!.project_id,
          division: "media",
          title: `[${video!.video_code} · Clip #${clip!.clip_number}] ${roleLabel}: ${clip!.title}`,
          description: desc,
          category,
          priority: "normal",
          status_id: defaultStatus.id,
          created_by: profile!.id,
          owner_id: assigneeId,
          estimated_hours: 1.5,
        })
        .select("id")
        .single();

      if (task?.id) {
        await supabase.from("task_assignees").insert({
          task_id: task.id,
          user_id: assigneeId,
          assigned_by: profile!.id,
        });
      }
      return task?.id ?? null;
    }

    // 1. Assign Clip Editor -> auto-create My Work task + notify
    if (updates.editor_id && updates.editor_id !== clip.editor_id) {
      const taskId = await syncMyWorkTask(
        String(updates.editor_id),
        "Edit Reel",
        "Reel Editing",
        `Source Video: ${video.video_code} (${video.title})\nSource Link: ${
          video.edited_video_url ?? "See Media Pipeline"
        }\nTimestamps: ${clip.start_timestamp ?? "—"} to ${clip.end_timestamp ?? "—"}\nBrief:\n${
          clip.brief_notes ?? "—"
        }`
      );
      if (taskId) updates.editor_task_id = taskId;
      if (clip.clip_status === "brief_ready") updates.clip_status = "editing";

      await dispatchNotification({
        organizationId: profile.organization_id,
        userIds: [String(updates.editor_id)],
        type: "task_assigned",
        title: `Reel Assigned: ${video.video_code} Clip #${clip.clip_number}`,
        body: `"${clip.title}" (${clip.start_timestamp ?? ""}–${clip.end_timestamp ?? ""}). Assigned by ${profile.full_name}.`,
        entityType: "task",
        entityId: taskId ?? video.id,
      });
    }

    // 2. Assign Thumbnail Designer -> auto-create My Work task + notify
    if (updates.designer_id && updates.designer_id !== clip.designer_id) {
      const taskId = await syncMyWorkTask(
        String(updates.designer_id),
        "Design Thumbnail",
        "Thumbnail Design",
        `Source Video: ${video.video_code} (${video.title})\nClip #${clip.clip_number}: ${
          clip.title
        }\nThumbnail Text:\n${clip.thumbnail_text ?? "—"}\nBrief:\n${clip.brief_notes ?? "—"}`
      );
      if (taskId) updates.designer_task_id = taskId;
      if (clip.thumbnail_status === "pending") updates.thumbnail_status = "in_progress";

      await dispatchNotification({
        organizationId: profile.organization_id,
        userIds: [String(updates.designer_id)],
        type: "task_assigned",
        title: `Thumbnail Assigned: ${video.video_code} Clip #${clip.clip_number}`,
        body: `Thumbnail text: "${clip.thumbnail_text ?? clip.title}". Assigned by ${profile.full_name}.`,
        entityType: "task",
        entityId: taskId ?? video.id,
      });
    }

    // 3. Assign Publisher (Stage 6 Posting) -> auto-create My Work task with final video link + caption + notify
    if (updates.publisher_id && updates.publisher_id !== clip.publisher_id) {
      const finalLink = (updates.edited_reel_url as string) || clip.edited_reel_url || "Pending final link";
      const thumbLink = (updates.thumbnail_url as string) || clip.thumbnail_url || "Pending thumbnail link";
      const captionText = (updates.post_caption as string) || clip.post_caption || clip.brief_notes || "Write caption before posting";
      const taskId = await syncMyWorkTask(
        String(updates.publisher_id),
        "Post Reel",
        "Posting",
        `Ready for Social Media Posting!\nVideo: ${video.video_code} · Clip #${clip.clip_number} (${clip.title})\nFinal Reel Link: ${finalLink}\nThumbnail Link: ${thumbLink}\nCaption / Brief:\n${captionText}\n\nSteps: Finalize caption, publish on social media, paste live URL in Media Pipeline, and mark Published.`
      );
      if (taskId) updates.publisher_task_id = taskId;
      if (["approved", "manager_review"].includes(String(updates.clip_status ?? clip.clip_status))) {
        updates.clip_status = "ready_for_posting";
      }

      await dispatchNotification({
        organizationId: profile.organization_id,
        userIds: [String(updates.publisher_id)],
        type: "task_assigned",
        title: `Ready to Post: ${video.video_code} Clip #${clip.clip_number}`,
        body: `"${clip.title}" is approved and ready for posting. Final link: ${finalLink}`,
        entityType: "task",
        entityId: taskId ?? video.id,
      });
    }

    // Notify editor on revision requested
    if (updates.clip_status === "revision_required" && clip.editor_id) {
      await dispatchNotification({
        organizationId: profile.organization_id,
        userIds: [clip.editor_id],
        type: "revision_requested",
        title: `Revision Needed: ${video.video_code} Clip #${clip.clip_number}`,
        body: `${profile.full_name}: ${String(updates.manager_feedback ?? "Please review clip edits.")}`,
        entityType: "media_video",
        entityId: video.id,
      });
    }

    const { data: updatedClip, error } = await supabase
      .from("media_video_clips")
      .update(updates)
      .eq("id", clipId)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // Auto-complete linked My Work publisher task when clip is marked Published
    if (updates.clip_status === "published" && updatedClip?.publisher_task_id) {
      const { data: doneStatus } = await supabase
        .from("task_statuses")
        .select("id")
        .eq("organization_id", profile.organization_id)
        .eq("is_completed", true)
        .limit(1)
        .maybeSingle();
      if (doneStatus?.id) {
        await supabase
          .from("tasks")
          .update({ status_id: doneStatus.id, completed_at: new Date().toISOString() })
          .eq("id", updatedClip.publisher_task_id)
          .eq("organization_id", profile.organization_id);
      }
    }

    return NextResponse.json({ clip: updatedClip });
  } catch (err) {
    console.error("Clip PATCH error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; clipId: string }> }
) {
  const { id: videoId, clipId } = await context.params;
  const profile = await getCurrentProfile();
  if (!isManagerOrAdmin(profile)) {
    return NextResponse.json({ error: "Manager or Admin required" }, { status: 403 });
  }

  const supabase = await getWriteClient();
  const { error } = await supabase
    .from("media_video_clips")
    .delete()
    .eq("id", clipId)
    .eq("video_id", videoId)
    .eq("organization_id", profile!.organization_id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
