import { after, NextResponse } from "next/server";
import { z } from "zod";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";
import { can } from "@/lib/permissions/rbac";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

const createTaskSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(6000).optional().nullable(),
  projectId: z.preprocess(
    (v) => (v === "" ? null : v),
    z.string().uuid().nullable().optional()
  ),
  category: z.string().max(100).optional().nullable(),
  division: z.enum(["media", "marketing"]).default("marketing"),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  statusId: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().uuid().optional()
  ),
  startDate: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  estimatedHours: z.coerce.number().min(0).max(500).default(0),
  assigneeIds: z.array(z.string().uuid()).optional().default([]),
  checklistItems: z.array(z.string().min(1)).optional().default([]),
  dependencyTaskIds: z.array(z.string().uuid()).optional().default([]),
});

export async function GET(request: Request) {
  const profile = await getCurrentProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const projectId = searchParams.get("projectId");

  const supabase = await createClient();
  let query = supabase
    .from("tasks")
    .select(
      "*, status:task_statuses(*), project:projects(id, name, code), assignees:task_assignees(*, profile:profiles!task_assignees_user_id_fkey(id, full_name, avatar_url, designation)), checklists:task_checklists(*), comments:task_comments(id), attachments:task_attachments(id)"
    )
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  if (projectId) query = query.eq("project_id", projectId);

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ tasks: data ?? [] });
}

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!can(profile, "create_task")) {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 });
    }

    const parsed = createTaskSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid task data" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const supabase = await getWriteClient();

    let statusId = d.statusId;
    if (!statusId) {
      const { data: defaultStatus } = await supabase
        .from("task_statuses")
        .select("id")
        .eq("organization_id", profile!.organization_id)
        .eq("is_default", true)
        .limit(1)
        .single();
      statusId = defaultStatus?.id;
    }

    if (!statusId) {
      return NextResponse.json(
        { error: "No default task status configured" },
        { status: 400 }
      );
    }

    const { data: task, error } = await supabase
      .from("tasks")
      .insert({
        organization_id: profile!.organization_id,
        project_id: d.projectId || null,
        title: d.title.trim(),
        description: d.description?.trim() || null,
        category: d.category?.trim() || null,
        division: d.division,
        priority: d.priority,
        status_id: statusId,
        created_by: profile!.id,
        owner_id: d.assigneeIds[0] ?? profile!.id,
        start_date: d.startDate || null,
        due_date: d.dueDate || null,
        estimated_hours: d.estimatedHours,
      })
      .select("*, project:projects(name)")
      .single();

    if (error || !task) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to create task" },
        { status: 400 }
      );
    }

    if (d.assigneeIds.length > 0) {
      await supabase.from("task_assignees").insert(
        d.assigneeIds.map((uid) => ({
          task_id: task.id,
          user_id: uid,
          assigned_by: profile!.id,
        }))
      );
    }

    if (d.checklistItems.length > 0) {
      await supabase.from("task_checklists").insert(
        d.checklistItems.map((title, idx) => ({
          task_id: task.id,
          title: title.trim(),
          sort_order: idx,
        }))
      );
    }

    if (d.dependencyTaskIds.length > 0) {
      await supabase.from("task_dependencies").insert(
        d.dependencyTaskIds.map((depId) => ({
          task_id: task.id,
          depends_on_task_id: depId,
        }))
      );
    }

    // Run activity log & email/GChat/in-app notifications in the background so task creation returns instantly
    after(async () => {
      await supabase.from("activity_logs").insert({
        organization_id: profile!.organization_id,
        actor_id: profile!.id,
        entity_type: "task",
        entity_id: task.id,
        action: "task_created",
        summary: `Created task ${task.task_number}: "${task.title}"`,
        metadata: {
          task_number: task.task_number,
          priority: task.priority,
          assignees: d.assigneeIds,
        },
      });

      if (d.assigneeIds.length > 0) {
        const projectName =
          (task.project as { name?: string } | null)?.name ?? "General Workspace";
        await dispatchNotification({
          organizationId: profile!.organization_id,
          userIds: d.assigneeIds,
          type: "task_assigned",
          title: `New Task Assigned: ${task.task_number} — ${task.title}`,
          body: `Project: ${projectName} | Priority: ${task.priority.toUpperCase()} | Deadline: ${
            task.due_date ?? "Not set"
          }. Assigned by ${profile!.full_name}.`,
          entityType: "task",
          entityId: task.id,
        });
      }
    });

    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    console.error("Create task error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
