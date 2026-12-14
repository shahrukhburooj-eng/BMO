import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { runDueDateReminders } from "@/lib/notifications/reminders";

export async function POST() {
  const profile = await getCurrentProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await runDueDateReminders(profile.organization_id);
  return NextResponse.json({ ok: true, ...result });
}
