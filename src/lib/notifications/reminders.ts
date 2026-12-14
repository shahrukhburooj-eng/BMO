import { createAdminClient } from "@/lib/supabase/admin";
import { hasServiceRoleKey } from "@/lib/supabase/config";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

export async function runDueDateReminders(organizationId?: string) {
  if (!hasServiceRoleKey()) {
    return { skipped: true, checked: 0, approachingCount: 0, overdueCount: 0 };
  }

  const admin = createAdminClient();
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  const startOfTodayIso = `${today}T00:00:00.000Z`;

  let query = admin
    .from("tasks")
    .select(
      "id, organization_id, task_number, title, due_date, priority, status:task_statuses!inner(is_terminal), assignees:task_assignees(user_id)"
    )
    .is("archived_at", null)
    .eq("status.is_terminal", false)
    .not("due_date", "is", null)
    .lte("due_date", tomorrow);

  if (organizationId) {
    query = query.eq("organization_id", organizationId);
  }

  const { data: openTasks } = await query;
  if (!openTasks?.length) {
    return { skipped: false, checked: 0, approachingCount: 0, overdueCount: 0 };
  }

  // Fetch reminders already sent today to prevent duplicates
  const taskIds = openTasks.map((t) => t.id);
  const { data: sentToday } = await admin
    .from("notifications")
    .select("entity_id, type")
    .in("entity_id", taskIds)
    .in("type", ["deadline_approaching", "task_overdue"])
    .gte("created_at", startOfTodayIso);

  const alreadySent = new Set(
    (sentToday ?? []).map((n: { entity_id: string | null; type: string }) => `${n.entity_id}:${n.type}`)
  );

  // Cache managers/admins per org for overdue escalations
  const managerCache = new Map<string, string[]>();
  async function getManagerIds(orgId: string): Promise<string[]> {
    if (managerCache.has(orgId)) return managerCache.get(orgId)!;
    const { data: managers } = await admin
      .from("profiles")
      .select("id, role:roles!inner(slug)")
      .eq("organization_id", orgId)
      .eq("status", "active")
      .in("role.slug", ["owner_admin", "manager"]);
    const ids = (managers ?? []).map((m: { id: string }) => m.id);
    managerCache.set(orgId, ids);
    return ids;
  }

  let approachingCount = 0;
  let overdueCount = 0;

  for (const t of openTasks) {
    const assigneeIds = ((t.assignees as Array<{ user_id: string }>) ?? []).map((a) => a.user_id);
    if (!assigneeIds.length || !t.due_date) continue;

    if (t.due_date < today) {
      if (alreadySent.has(`${t.id}:task_overdue`)) continue;
      overdueCount++;
      const managers = await getManagerIds(t.organization_id);
      await dispatchNotification({
        organizationId: t.organization_id,
        userIds: [...assigneeIds, ...managers],
        type: "task_overdue",
        title: `Overdue Task: ${t.task_number} — ${t.title}`,
        body: `Deadline was ${t.due_date}. Priority: ${t.priority.toUpperCase()}. Please update progress or contact your manager.`,
        entityType: "task",
        entityId: t.id,
      });
    } else if (t.due_date === today || t.due_date === tomorrow) {
      if (alreadySent.has(`${t.id}:deadline_approaching`)) continue;
      approachingCount++;
      const whenLabel = t.due_date === today ? "today" : `tomorrow (${t.due_date})`;
      await dispatchNotification({
        organizationId: t.organization_id,
        userIds: assigneeIds,
        type: "deadline_approaching",
        title: `Reminder: ${t.task_number} due ${whenLabel}`,
        body: `"${t.title}" is due ${whenLabel}. Priority: ${t.priority.toUpperCase()}.`,
        entityType: "task",
        entityId: t.id,
      });
    }
  }

  return {
    skipped: false,
    checked: openTasks.length,
    approachingCount,
    overdueCount,
  };
}
