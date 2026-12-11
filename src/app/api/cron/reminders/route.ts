import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasServiceRoleKey } from "@/lib/supabase/config";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (secret && authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasServiceRoleKey()) {
    return NextResponse.json({ skipped: true, reason: "Supabase not configured" });
  }

  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const { data: openTasks } = await admin
    .from("tasks")
    .select(
      "id, organization_id, task_number, title, due_date, priority, status:task_statuses!inner(is_terminal), assignees:task_assignees(user_id)"
    )
    .is("archived_at", null)
    .eq("status.is_terminal", false)
    .not("due_date", "is", null)
    .lte("due_date", tomorrow);

  let approachingCount = 0;
  let overdueCount = 0;

  for (const t of openTasks ?? []) {
    const userIds = ((t.assignees as Array<{ user_id: string }>) ?? []).map((a) => a.user_id);
    if (!userIds.length) continue;

    if (t.due_date && t.due_date < today) {
      overdueCount++;
      await dispatchNotification({
        organizationId: t.organization_id,
        userIds,
        type: "task_overdue",
        title: `Overdue Task: ${t.task_number} — ${t.title}`,
        body: `Deadline was ${t.due_date}. Priority: ${t.priority.toUpperCase()}. Please update status or coordinate with your manager.`,
        entityType: "task",
        entityId: t.id,
      });
    } else if (t.due_date === today || t.due_date === tomorrow) {
      approachingCount++;
      await dispatchNotification({
        organizationId: t.organization_id,
        userIds,
        type: "deadline_approaching",
        title: `Deadline Approaching: ${t.task_number} — ${t.title}`,
        body: `Due on ${t.due_date}. Priority: ${t.priority.toUpperCase()}.`,
        entityType: "task",
        entityId: t.id,
      });
    }
  }

  return NextResponse.json({
    ok: true,
    checked: openTasks?.length ?? 0,
    approachingCount,
    overdueCount,
  });
}
