import { after, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";
import { isManagerOrAdmin } from "@/lib/permissions/rbac";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

const createVideoSchema = z.object({
  title: z.string().min(2).max(200),
  videoType: z
    .enum(["Class", "Dawra", "Jummah Khutbah", "Lecture", "Podcast", "Event", "Other"])
    .default("Class"),
  speakerName: z.string().max(140).optional().nullable(),
  recordingDate: z.string().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  cameramanId: z.string().uuid().optional().nullable(),
  censorRequired: z.boolean().default(true),
  recordingNotes: z.string().max(2000).optional().nullable(),
});

export async function GET() {
  const profile = await getCurrentProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await getWriteClient();
  const { data, error } = await supabase
    .from("media_videos")
    .select("*, clips:media_video_clips(*)")
    .eq("organization_id", profile.organization_id)
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ videos: data ?? [] });
}

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isManagerOrAdmin(profile)) {
      return NextResponse.json(
        { error: "Only Owner / Admin or Manager can create video productions" },
        { status: 403 }
      );
    }

    const parsed = createVideoSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid video data" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const supabase = await getWriteClient();

    const { data: video, error } = await supabase
      .from("media_videos")
      .insert({
        organization_id: profile.organization_id,
        title: d.title.trim(),
        video_type: d.videoType,
        speaker_name: d.speakerName?.trim() || null,
        recording_date: d.recordingDate || null,
        project_id: d.projectId || null,
        cameraman_id: d.cameramanId || null,
        censor_required: d.censorRequired,
        censor_status: d.censorRequired ? "pending" : "not_needed",
        recording_notes: d.recordingNotes?.trim() || null,
        stage: "recording",
        created_by: profile.id,
      })
      .select("*")
      .single();

    if (error || !video) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to create video production" },
        { status: 400 }
      );
    }

    after(async () => {
      await supabase.from("activity_logs").insert({
        organization_id: profile.organization_id,
        actor_id: profile.id,
        entity_type: "media_video",
        entity_id: video.id,
        action: "media_video_created",
        summary: `Started video production ${video.video_code}: "${video.title}" (${video.video_type})`,
      });

      if (d.cameramanId) {
        // Auto-create linked My Work task for the Cameraman
        const { data: defaultStatus } = await supabase
          .from("task_statuses")
          .select("id")
          .eq("organization_id", profile.organization_id)
          .eq("is_default", true)
          .limit(1)
          .single();

        if (defaultStatus?.id) {
          const { data: task } = await supabase
            .from("tasks")
            .insert({
              organization_id: profile.organization_id,
              project_id: d.projectId || null,
              division: "media",
              title: `[${video.video_code}] Record ${video.video_type}: ${video.title}`,
              description: `Cameraman Recording Sheet for ${video.video_code}.\nSpeaker: ${
                video.speaker_name ?? "—"
              }\nDate: ${video.recording_date ?? "—"}\nNotes: ${video.recording_notes ?? "—"}`,
              category: "Recording",
              priority: "high",
              status_id: defaultStatus.id,
              created_by: profile.id,
              owner_id: d.cameramanId,
              due_date: d.recordingDate || null,
              estimated_hours: 2,
            })
            .select("id")
            .single();

          if (task?.id) {
            await supabase.from("task_assignees").insert({
              task_id: task.id,
              user_id: d.cameramanId,
              assigned_by: profile.id,
            });
          }
        }

        await dispatchNotification({
          organizationId: profile.organization_id,
          userIds: [d.cameramanId],
          type: "task_assigned",
          title: `Cameraman Assigned: ${video.video_code} — ${video.title}`,
          body: `Type: ${video.video_type}${
            video.recording_date ? ` | Date: ${video.recording_date}` : ""
          }. Update video/audio quality & footage handoff in Media Pipeline.`,
          entityType: "media_video",
          entityId: video.id,
        });
      }
    });

    return NextResponse.json({ video }, { status: 201 });
  } catch (err) {
    console.error("Media video POST error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
