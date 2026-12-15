import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";

const timeEntrySchema = z.object({
  taskId: z.string().uuid(),
  workDate: z.string().optional(),
  durationMinutes: z.coerce.number().int().min(1).max(1440),
  entryType: z.enum(["manual", "timer"]).default("manual"),
  startedAt: z.string().optional().nullable(),
  endedAt: z.string().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export async function POST(request: Request) {
  const profile = await getCurrentProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = timeEntrySchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid time entry" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const supabase = await getWriteClient();
  const { data: entry, error } = await supabase
    .from("time_entries")
    .insert({
      organization_id: profile.organization_id,
      task_id: d.taskId,
      user_id: profile.id,
      work_date: d.workDate || new Date().toISOString().slice(0, 10),
      started_at: d.startedAt || null,
      ended_at: d.endedAt || null,
      duration_minutes: d.durationMinutes,
      entry_type: d.entryType,
      notes: d.notes?.trim() || null,
    })
    .select("*, user:profiles(id, full_name)")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await supabase.from("activity_logs").insert({
    organization_id: profile.organization_id,
    actor_id: profile.id,
    entity_type: "task",
    entity_id: d.taskId,
    action: "time_logged",
    summary: `${profile.full_name} logged ${(d.durationMinutes / 60).toFixed(2)}h`,
    metadata: { duration_minutes: d.durationMinutes, entry_type: d.entryType },
  });

  return NextResponse.json({ entry }, { status: 201 });
}
