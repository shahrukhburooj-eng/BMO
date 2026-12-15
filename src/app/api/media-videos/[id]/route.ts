import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";
import { isManagerOrAdmin } from "@/lib/permissions/rbac";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

async function createLinkedMediaTask({
  supabase,
  orgId,
  projectId,
  actorId,
  assigneeId,
  title,
  description,
  category,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  orgId: string;
  projectId: string | null;
  actorId: string;
  assigneeId: string;
  title: string;
  description: string;
  category: string;
}) {
  const { data: defaultStatus } = await supabase
    .from("task_statuses")
    .select("id")
    .eq("organization_id", orgId)
    .eq("is_default", true)
    .limit(1)
    .single();
  if (!defaultStatus?.id) return null;

  const { data: task } = await supabase
    .from("tasks")
    .insert({
      organization_id: orgId,
      project_id: projectId,
      division: "media",
      title,
      description,
      category,
      priority: "normal",
      status_id: defaultStatus.id,
      created_by: actorId,
      owner_id: assigneeId,
      estimated_hours: 2,
    })
    .select("id")
    .single();

  if (task?.id) {
    await supabase.from("task_assignees").insert({
      task_id: task.id,
      user_id: assigneeId,
      assigned_by: actorId,
    });
  }
  return task?.id ?? null;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const profile = await getCurrentProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await getWriteClient();
  const { data: video, error } = await supabase
    .from("media_videos")
    .select("*, clips:media_video_clips(*)")
    .eq("id", id)
    .eq("organization_id", profile.organization_id)
    .maybeSingle();

  if (error || !video) {
    return NextResponse.json({ error: "Video production not found" }, { status: 404 });
  }

  return NextResponse.json({ video });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const supabase = await getWriteClient();

    const { data: existing } = await supabase
      .from("media_videos")
      .select("*")
      .eq("id", id)
      .eq("organization_id", profile.organization_id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: "Video production not found" }, { status: 404 });
    }

    const manager = isManagerOrAdmin(profile);
    const updates: Record<string, unknown> = {};

    const allowedKeys = [
      "title",
      "video_type",
      "speaker_name",
      "recording_date",
      "project_id",
      "stage",
      "cameraman_id",
      "video_quality",
      "audio_quality",
      "footage_location",
      "footage_editor_id",
      "recording_notes",
      "long_editor_id",
      "edited_video_url",
      "censor_required",
      "censor_reviewer_id",
      "censor_status",
      "censor_notes",
      "clipper_id",
      "publisher_id",
      "final_published_url",
    ];

    for (const k of allowedKeys) {
      if (k in body) updates[k] = body[k];
    }

    // Auto-timestamps on key transitions
    if (updates.censor_required === false && !updates.censor_status) {
      updates.censor_status = "not_needed";
    }
    if (updates.censor_status === "approved") {
      updates.censored_at = new Date().toISOString();
      if (!updates.stage && existing.stage === "censor_review") {
        updates.stage = "clipping_briefs";
      }
    }
    if (updates.censor_status === "revision_required") {
      updates.stage = "long_editing";
    }
    if (updates.stage === "published" || (updates.final_published_url && !existing.published_at)) {
      updates.published_at = new Date().toISOString();
    }

    // Only managers/admins can reassign roles
    const roleFields = ["cameraman_id", "long_editor_id", "censor_reviewer_id", "clipper_id", "publisher_id"];
    if (!manager && roleFields.some((f) => f in updates && updates[f] !== existing[f])) {
      return NextResponse.json(
        { error: "Only Owner / Admin or Manager can assign pipeline roles" },
        { status: 403 }
      );
    }

    const { data: video, error } = await supabase
      .from("media_videos")
      .update(updates)
      .eq("id", id)
      .eq("organization_id", profile.organization_id)
      .select("*, clips:media_video_clips(*)")
      .single();

    if (error || !video) {
      return NextResponse.json({ error: error?.message ?? "Update failed" }, { status: 400 });
    }

    // Create linked My Work tasks + notify newly assigned role owners
    const roleNotifications: Array<{
      field: string;
      label: string;
      category: string;
      desc: string;
    }> = [
      {
        field: "long_editor_id",
        label: "Long-Form Video Editing",
        category: "Video Editing",
        desc: `Edit long-form video ${video.video_code}: ${video.title}. Footage location: ${
          video.footage_location ?? "See Media Pipeline"
        }`,
      },
      {
        field: "censor_reviewer_id",
        label: "Censor Review",
        category: "Censor Review",
        desc: `Censor review ${video.video_code}: ${video.title}. Edited video: ${
          video.edited_video_url ?? "Pending link"
        }`,
      },
      {
        field: "clipper_id",
        label: "Video Clipping & Reel Briefs",
        category: "Clipping",
        desc: `Watch ${video.video_code} (${video.title}) and add 10–25 reel clip briefs in the Media Pipeline.`,
      },
      {
        field: "publisher_id",
        label: "Publish Long Video",
        category: "Publishing",
        desc: `Publish ${video.video_code} (${video.title}). Final video link: ${
          video.edited_video_url ?? "See Media Pipeline"
        }`,
      },
    ];

    for (const item of roleNotifications) {
      const newUid = updates[item.field] as string | null | undefined;
      if (newUid && newUid !== existing[item.field]) {
        await createLinkedMediaTask({
          supabase,
          orgId: profile.organization_id,
          projectId: video.project_id,
          actorId: profile.id,
          assigneeId: newUid,
          title: `[${video.video_code}] ${item.label}: ${video.title}`,
          description: item.desc,
          category: item.category,
        });

        await dispatchNotification({
          organizationId: profile.organization_id,
          userIds: [newUid],
          type: "task_assigned",
          title: `${item.label}: ${video.video_code}`,
          body: `${profile.full_name} assigned you to ${item.label} for "${video.title}".`,
          entityType: "media_video",
          entityId: video.id,
        });
      }
    }

    await supabase.from("activity_logs").insert({
      organization_id: profile.organization_id,
      actor_id: profile.id,
      entity_type: "media_video",
      entity_id: video.id,
      action: "media_video_updated",
      summary: `Updated ${video.video_code} (stage: ${video.stage})`,
      metadata: updates,
    });

    return NextResponse.json({ video });
  } catch (err) {
    console.error("Media video PATCH error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const profile = await getCurrentProfile();
  if (!isManagerOrAdmin(profile)) {
    return NextResponse.json({ error: "Manager or Admin required" }, { status: 403 });
  }

  const supabase = await getWriteClient();
  const { error } = await supabase
    .from("media_videos")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id)
    .eq("organization_id", profile!.organization_id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
