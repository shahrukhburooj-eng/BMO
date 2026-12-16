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
  dueDate,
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
  dueDate?: string | null;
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
      due_date: dueDate || null,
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

async function completeLinkedTask(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  orgId: string,
  taskId: string | null | undefined
) {
  if (!taskId) return;
  const { data: doneStatus } = await supabase
    .from("task_statuses")
    .select("id")
    .eq("organization_id", orgId)
    .eq("is_completed", true)
    .limit(1)
    .maybeSingle();

  if (!doneStatus?.id) return;

  await supabase
    .from("tasks")
    .update({
      status_id: doneStatus.id,
      completed_at: new Date().toISOString(),
    })
    .eq("id", taskId)
    .eq("organization_id", orgId);
}

async function getManagerAndOwnerIds(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  orgId: string,
  excludeUserId?: string
): Promise<string[]> {
  const { data } = await supabase
    .from("profiles")
    .select("id, role:roles(slug)")
    .eq("organization_id", orgId)
    .eq("status", "active");

  return (data ?? [])
    .filter((p: { id: string; role?: { slug?: string } | Array<{ slug?: string }> }) => {
      const slug = Array.isArray(p.role) ? p.role[0]?.slug : p.role?.slug;
      return (slug === "owner_admin" || slug === "manager") && p.id !== excludeUserId;
    })
    .map((p: { id: string }) => p.id);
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
      "handover_date",
      "recording_notes",
      "long_editor_id",
      "edited_video_url",
      "long_edit_brief",
      "long_edit_due_date",
      "long_thumbnail_designer_id",
      "long_thumbnail_url",
      "long_thumbnail_status",
      "long_thumbnail_text",
      "long_thumbnail_brief",
      "long_thumbnail_due_date",
      "censor_required",
      "censor_reviewer_id",
      "censor_status",
      "censor_notes",
      "clipper_id",
      "publisher_id",
      "post_caption",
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
    if (updates.edited_video_url && updates.edited_video_url !== existing.edited_video_url) {
      updates.long_edit_completed_at = new Date().toISOString();
    }
    if (updates.long_thumbnail_url && !updates.long_thumbnail_status && existing.long_thumbnail_status === "pending") {
      updates.long_thumbnail_status = "in_progress";
    }
    if (updates.stage === "published" || (updates.final_published_url && !existing.published_at)) {
      updates.published_at = new Date().toISOString();
    }

    // Only managers/admins can reassign roles
    const roleFields = [
      "cameraman_id",
      "long_editor_id",
      "long_thumbnail_designer_id",
      "censor_reviewer_id",
      "clipper_id",
      "publisher_id",
    ];
    if (!manager && roleFields.some((f) => f in updates && updates[f] !== existing[f])) {
      return NextResponse.json(
        { error: "Only Owner / Admin or Manager can assign pipeline roles" },
        { status: 403 }
      );
    }

    // Only Owner/Admin, Manager, assigned Publisher, or Social Media Executive can mark Published
    if (
      updates.stage === "published" &&
      !manager &&
      existing.publisher_id !== profile.id &&
      profile.role?.slug !== "social_media_executive"
    ) {
      return NextResponse.json(
        { error: "Only the assigned Publisher (Social Media), Manager, or Owner can mark a video Published" },
        { status: 403 }
      );
    }

    // Pre-create linked publisher task if publisher_id newly assigned so we can store long_publisher_task_id
    if (updates.publisher_id && updates.publisher_id !== existing.publisher_id) {
      const readyVideo = (updates.edited_video_url as string) ?? existing.edited_video_url ?? "Pending link";
      const readyThumb = (updates.long_thumbnail_url as string) ?? existing.long_thumbnail_url ?? "Pending thumbnail";
      const caption = (updates.post_caption as string) ?? existing.post_caption ?? "Write caption before posting";
      const pubTaskId = await createLinkedMediaTask({
        supabase,
        orgId: profile.organization_id,
        projectId: existing.project_id,
        actorId: profile.id,
        assigneeId: String(updates.publisher_id),
        title: `[${existing.video_code}] Publish Long Video: ${existing.title}`,
        description: `Ready for Social Media Publishing!\n\nFull Ready Video Link: ${readyVideo}\nThumbnail Link: ${readyThumb}\nCaption:\n${caption}\n\nSteps: Add/finalize caption, publish on social media, paste the live post link in Media Pipeline, and mark Published.`,
        category: "Publishing",
      });
      if (pubTaskId) {
        updates.long_publisher_task_id = pubTaskId;
      }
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
      dueDate?: string | null;
      skipTaskCreate?: boolean;
    }> = [
      {
        field: "long_editor_id",
        label: "Long-Form Video Editing",
        category: "Video Editing",
        dueDate: video.long_edit_due_date ?? null,
        desc: `Edit long-form video ${video.video_code}: ${video.title} (${video.video_type}).\nSpeaker: ${
          video.speaker_name ?? "—"
        }\nFootage Location: ${video.footage_location ?? "See Media Pipeline"}\nHandover Date: ${
          video.handover_date ?? "—"
        }\nEditing Brief / Instructions:\n${
          video.long_edit_brief ?? video.recording_notes ?? "Check Media Pipeline for details."
        }`,
      },
      {
        field: "long_thumbnail_designer_id",
        label: "Long Video Thumbnail Design",
        category: "Thumbnail Design",
        dueDate: video.long_thumbnail_due_date ?? null,
        desc: `Design YouTube / Long-Form thumbnail for ${video.video_code}: ${video.title} (${video.video_type}).\nSpeaker: ${
          video.speaker_name ?? "—"
        }\nText on Thumbnail: ${video.long_thumbnail_text ?? video.title}\nDesign Brief / Style / References:\n${
          video.long_thumbnail_brief ?? video.recording_notes ?? "Check Media Pipeline for details."
        }${video.edited_video_url ? `\nEdited Video Link: ${video.edited_video_url}` : ""}`,
      },
      {
        field: "censor_reviewer_id",
        label: "Censor Review",
        category: "Censor Review",
        desc: `Censor review ${video.video_code}: ${video.title}.\nEdited video: ${
          video.edited_video_url ?? "Pending link"
        }`,
      },
      {
        field: "clipper_id",
        label: "Video Clipping & Reel Briefs",
        category: "Clipping",
        desc: `Watch ${video.video_code} (${video.title}) and add 10–25 reel clip briefs in the Media Pipeline.\nSource video: ${
          video.edited_video_url ?? "See Media Pipeline"
        }`,
      },
      {
        field: "publisher_id",
        label: "Publish Long Video",
        category: "Publishing",
        desc: `Publish ${video.video_code} (${video.title}).\nFinal video link: ${
          video.edited_video_url ?? "See Media Pipeline"
        }\nThumbnail: ${video.long_thumbnail_url ?? "See Media Pipeline"}`,
        skipTaskCreate: true,
      },
    ];

    for (const item of roleNotifications) {
      const newUid = updates[item.field] as string | null | undefined;
      if (newUid && newUid !== existing[item.field]) {
        if (!item.skipTaskCreate) {
          await createLinkedMediaTask({
            supabase,
            orgId: profile.organization_id,
            projectId: video.project_id,
            actorId: profile.id,
            assigneeId: newUid,
            title: `[${video.video_code}] ${item.label}: ${video.title}`,
            description: item.desc,
            category: item.category,
            dueDate: item.dueDate ?? null,
          });
        }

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

    // Notify Managers / Owner when Cameraman saves sheet, Editor submits link, or Designer submits thumbnail
    const managerIds = await getManagerAndOwnerIds(supabase, profile.organization_id, profile.id);
    if (managerIds.length > 0) {
      if (body._notifyEvent === "cameraman_sheet_saved") {
        await dispatchNotification({
          organizationId: profile.organization_id,
          userIds: managerIds,
          type: "task_approved",
          title: `Footage Handed Over: ${video.video_code} — ${video.title}`,
          body: `${profile.full_name} saved the Cameraman Sheet${
            video.handover_date ? ` (Handover Date: ${video.handover_date})` : ""
          }. Video: ${video.video_quality ?? "—"} | Audio: ${
            video.audio_quality ?? "—"
          }. Ready to assign Long Editor & Thumbnail Designer.`,
          entityType: "media_video",
          entityId: video.id,
        });
      } else if (body._notifyEvent === "long_edit_submitted") {
        await dispatchNotification({
          organizationId: profile.organization_id,
          userIds: managerIds,
          type: "task_approved",
          title: `Long Edit Ready: ${video.video_code} — ${video.title}`,
          body: `${profile.full_name} submitted the edited long-form video link. Ready for Censor / Review.`,
          entityType: "media_video",
          entityId: video.id,
        });
      } else if (body._notifyEvent === "long_thumbnail_submitted") {
        await dispatchNotification({
          organizationId: profile.organization_id,
          userIds: managerIds,
          type: "task_approved",
          title: `Long Thumbnail Ready: ${video.video_code} — ${video.title}`,
          body: `${profile.full_name} uploaded the long-form thumbnail link.`,
          entityType: "media_video",
          entityId: video.id,
        });
      } else if (updates.stage === "published" && existing.stage !== "published") {
        await dispatchNotification({
          organizationId: profile.organization_id,
          userIds: managerIds,
          type: "task_approved",
          title: `Published: ${video.video_code} — ${video.title}`,
          body: `${profile.full_name} marked "${video.title}" as published.${
            video.final_published_url ? ` Link: ${video.final_published_url}` : ""
          }`,
          entityType: "media_video",
          entityId: video.id,
        });
      }
    }

    // Auto-complete the linked My Work publishing task when marked Published
    if (updates.stage === "published") {
      await completeLinkedTask(
        supabase,
        profile.organization_id,
        video.long_publisher_task_id
      );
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
