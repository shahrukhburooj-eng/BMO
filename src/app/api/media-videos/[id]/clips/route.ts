import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";

const batchClipsSchema = z.object({
  clips: z
    .array(
      z.object({
        title: z.string().min(2).max(200),
        startTimestamp: z.string().max(30).optional().nullable(),
        endTimestamp: z.string().max(30).optional().nullable(),
        briefNotes: z.string().max(3000).optional().nullable(),
        thumbnailText: z.string().max(240).optional().nullable(),
      })
    )
    .min(1)
    .max(50),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: videoId } = await context.params;
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const parsed = batchClipsSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid clip brief data" },
        { status: 400 }
      );
    }

    const supabase = await getWriteClient();
    const { data: video } = await supabase
      .from("media_videos")
      .select("id, video_code, title, stage")
      .eq("id", videoId)
      .eq("organization_id", profile.organization_id)
      .maybeSingle();

    if (!video) {
      return NextResponse.json({ error: "Video production not found" }, { status: 404 });
    }

    const { count: existingCount } = await supabase
      .from("media_video_clips")
      .select("id", { count: "exact", head: true })
      .eq("video_id", videoId);

    const startNum = (existingCount ?? 0) + 1;
    const rows = parsed.data.clips.map((c, idx) => ({
      organization_id: profile.organization_id,
      video_id: videoId,
      clip_number: startNum + idx,
      title: c.title.trim(),
      start_timestamp: c.startTimestamp?.trim() || null,
      end_timestamp: c.endTimestamp?.trim() || null,
      brief_notes: c.briefNotes?.trim() || null,
      thumbnail_text: c.thumbnailText?.trim() || null,
      created_by: profile.id,
      clip_status: "brief_ready",
      thumbnail_status: "pending",
    }));

    const { data: inserted, error } = await supabase
      .from("media_video_clips")
      .insert(rows)
      .select("*");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // Move video forward to reel_production if it was in clipping_briefs
    if (video.stage === "clipping_briefs") {
      await supabase
        .from("media_videos")
        .update({ stage: "reel_production" })
        .eq("id", videoId);
    }

    await supabase.from("activity_logs").insert({
      organization_id: profile.organization_id,
      actor_id: profile.id,
      entity_type: "media_video",
      entity_id: videoId,
      action: "clips_added",
      summary: `${profile.full_name} added ${rows.length} clip brief(s) to ${video.video_code}`,
    });

    return NextResponse.json({ clips: inserted ?? [] }, { status: 201 });
  } catch (err) {
    console.error("Add clips POST error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
