import { after, NextResponse } from "next/server";
import { createClient, getAuthUser, getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";
import { can, isManagerOrAdmin } from "@/lib/permissions/rbac";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await createClient();
  const [{ data: task, error }, { data: comments }, { data: attachments }, { data: timeEntries }, { data: activity }] =
    await Promise.all([
      supabase
        .from("tasks")
        .select(
          "*, status:task_statuses(*), project:projects(id, name, code), assignees:task_assignees(*, profile:profiles!task_assignees_user_id_fkey(id, full_name, avatar_url, designation, email)), checklists:task_checklists(*), dependencies:task_dependencies!task_dependencies_task_id_fkey(id, depends_on:tasks!task_dependencies_depends_on_task_id_fkey(id, task_number, title, status:task_statuses(name, color, is_terminal)))"
        )
        .eq("id", id)
        .single(),
      supabase
        .from("task_comments")
        .select("*, author:profiles(id, full_name, avatar_url, designation)")
        .eq("task_id", id)
        .is("deleted_at", null)
        .order("created_at", { ascending: true }),
      supabase
        .from("task_attachments")
        .select("*, uploader:profiles(id, full_name)")
        .eq("task_id", id)
        .order("created_at", { ascending: false }),
      supabase
        .from("time_entries")
        .select("*, user:profiles(id, full_name)")
        .eq("task_id", id)
        .order("work_date", { ascending: false }),
      supabase
        .from("activity_logs")
        .select("*, actor:profiles(id, full_name)")
        .eq("entity_type", "task")
        .eq("entity_id", id)
        .order("created_at", { ascending: false })
        .limit(40),
    ]);

  if (error || !task) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  return NextResponse.json({
    task,
    comments: comments ?? [],
    attachments: attachments ?? [],
    timeEntries: timeEntries ?? [],
    activity: activity ?? [],
  });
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

    // Verify task belongs to the user's organization & load assignees with their roles
    const { data: orgTask } = await supabase
      .from("tasks")
      .select(
        "id, organization_id, created_by, task_number, title, assignees:task_assignees(user_id, profile:profiles!task_assignees_user_id_fkey(id, role:roles(slug)))"
      )
      .eq("id", id)
      .eq("organization_id", profile.organization_id)
      .maybeSingle();

    if (!orgTask) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    const manager = isManagerOrAdmin(profile);
    const isCreator = orgTask.created_by === profile.id;
    const rawAssignees = (orgTask.assignees ?? []) as Array<{
      user_id: string;
      profile?:
        | { id: string; role?: { slug?: string } | Array<{ slug?: string }> }
        | Array<{ id: string; role?: { slug?: string } | Array<{ slug?: string }> }>;
    }>;
    const isAssigned = rawAssignees.some((a) => a.user_id === profile.id);
    const hasSocialMediaAssignee = rawAssignees.some((a) => {
      const prof = Array.isArray(a.profile) ? a.profile[0] : a.profile;
      const role = Array.isArray(prof?.role) ? prof?.role[0] : prof?.role;
      return role?.slug === "social_media_executive";
    });
    const isSocialMedia = profile.role?.slug === "social_media_executive";

    // 1. Toggle individual assignee completion state (only self if assigned, or Owner/Manager)
    if (body.action === "toggle_assignee_complete") {
      const targetUserId = body.userId ?? profile.id;
      if (!manager && (targetUserId !== profile.id || !isAssigned)) {
        return NextResponse.json(
          { error: "You can only update your own assigned part on this task" },
          { status: 403 }
        );
      }
      const isCompleted = Boolean(body.isCompleted);
      const { error } = await supabase
        .from("task_assignees")
        .update({
          is_completed: isCompleted,
          completed_at: isCompleted ? new Date().toISOString() : null,
        })
        .eq("task_id", id)
        .eq("user_id", targetUserId);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });

      after(async () => {
        await supabase.from("activity_logs").insert({
          organization_id: profile.organization_id,
          actor_id: profile.id,
          entity_type: "task",
          entity_id: id,
          action: isCompleted ? "assignee_completed" : "assignee_reopened",
          summary: `${profile.full_name} marked their part ${isCompleted ? "completed" : "in progress"}`,
        });

        // Notify other assignees (e.g. Social Media Publisher) + Owner/Managers when a member finishes their part
        if (isCompleted) {
          const otherAssignees = rawAssignees
            .map((a) => a.user_id)
            .filter((uid) => uid !== profile.id);
          const { data: orgProfiles } = await supabase
            .from("profiles")
            .select("id, role:roles(slug)")
            .eq("organization_id", profile.organization_id)
            .eq("status", "active");
          const managerIds = (orgProfiles ?? [])
            .filter((p: { id: string; role?: { slug?: string } | Array<{ slug?: string }> }) => {
              const slug = Array.isArray(p.role) ? p.role[0]?.slug : p.role?.slug;
              return (slug === "owner_admin" || slug === "manager") && p.id !== profile.id;
            })
            .map((p: { id: string }) => p.id);
          const notifyIds = Array.from(
            new Set([
              ...otherAssignees,
              ...managerIds,
              ...(orgTask.created_by && orgTask.created_by !== profile.id
                ? [orgTask.created_by]
                : []),
            ])
          );
          if (notifyIds.length > 0) {
            await dispatchNotification({
              organizationId: profile.organization_id,
              userIds: notifyIds,
              type: "task_approved",
              title: `Part Completed: ${orgTask.task_number} — ${orgTask.title}`,
              body: `${profile.full_name} marked their part Done on "${orgTask.title}" (${orgTask.task_number}).`,
              entityType: "task",
              entityId: id,
            });
          }
        }
      });
      return NextResponse.json({ ok: true });
    }

    // 2. Checklist actions
    if (body.action === "add_checklist") {
      const { error } = await supabase.from("task_checklists").insert({
        task_id: id,
        title: String(body.title ?? "").trim(),
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "toggle_checklist") {
      const isCompleted = Boolean(body.isCompleted);
      const { error } = await supabase
        .from("task_checklists")
        .update({
          is_completed: isCompleted,
          completed_by: isCompleted ? profile.id : null,
          completed_at: isCompleted ? new Date().toISOString() : null,
        })
        .eq("id", body.checklistId)
        .eq("task_id", id);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true });
    }

    // 3. Reassign / update assignees (Owner / Admin and Manager)
    if (body.action === "update_assignees") {
      if (!isManagerOrAdmin(profile)) {
        return NextResponse.json(
          { error: "Only Owner / Admin or Manager can assign or change task assignees" },
          { status: 403 }
        );
      }
      const assigneeIds: string[] = Array.isArray(body.assigneeIds) ? body.assigneeIds : [];
      await supabase.from("task_assignees").delete().eq("task_id", id);
      if (assigneeIds.length > 0) {
        await supabase.from("task_assignees").insert(
          assigneeIds.map((uid) => ({
            task_id: id,
            user_id: uid,
            assigned_by: profile.id,
          }))
        );
      }
      after(async () => {
        await supabase.from("activity_logs").insert({
          organization_id: profile.organization_id,
          actor_id: profile.id,
          entity_type: "task",
          entity_id: id,
          action: "task_reassigned",
          summary: `Updated task assignees (${assigneeIds.length} assigned)`,
        });
        if (assigneeIds.length) {
          const { data: t } = await supabase.from("tasks").select("task_number, title, due_date, priority").eq("id", id).single();
          if (t) {
            await dispatchNotification({
              organizationId: profile.organization_id,
              userIds: assigneeIds,
              type: "task_reassigned",
              title: `Task Assigned: ${t.task_number} — ${t.title}`,
              body: `You were assigned by ${profile.full_name}. Priority: ${t.priority.toUpperCase()} | Deadline: ${t.due_date ?? "Not set"}.`,
              entityType: "task",
              entityId: id,
            });
          }
        }
      });
      return NextResponse.json({ ok: true });
    }

    // 4. Standard field / status update
    const detailFields = [
      "title",
      "description",
      "category",
      "division",
      "priority",
      "project_id",
      "start_date",
      "due_date",
      "estimated_hours",
    ];
    const editingDetails = detailFields.some((k) => k in body);
    if (editingDetails && !isManagerOrAdmin(profile)) {
      if (orgTask.created_by !== profile.id) {
        return NextResponse.json(
          { error: "Only Owner/Admin, Manager, or the task creator can edit task details" },
          { status: 403 }
        );
      }
    }

    const updates: Record<string, unknown> = {};
    for (const key of [
      "title",
      "description",
      "category",
      "division",
      "priority",
      "project_id",
      "status_id",
      "start_date",
      "due_date",
      "estimated_hours",
      "position",
    ]) {
      if (key in body) updates[key] = body[key];
    }

    if ("project_id" in updates && updates.project_id) {
      const { data: targetProj } = await supabase
        .from("projects")
        .select("id")
        .eq("id", String(updates.project_id))
        .eq("organization_id", profile.organization_id)
        .maybeSingle();
      if (!targetProj) {
        return NextResponse.json(
          { error: "Target project not found" },
          { status: 400 }
        );
      }
    }

    let statusName = "";
    let statusSlug = "";
    if (typeof updates.status_id === "string") {
      if (!manager && !isCreator && !isAssigned) {
        return NextResponse.json(
          { error: "Only the task assigner, assigned member, Manager, or Owner can change task status" },
          { status: 403 }
        );
      }
      const { data: st } = await supabase
        .from("task_statuses")
        .select("name, slug, is_terminal")
        .eq("id", updates.status_id)
        .single();
      if (st) {
        const isMarkingCompleted = Boolean(st.is_terminal || st.slug === "completed");
        if (
          isMarkingCompleted &&
          hasSocialMediaAssignee &&
          !manager &&
          !isSocialMedia
        ) {
          return NextResponse.json(
            {
              error:
                "Only the Social Media Executive (Publisher), Manager, or Owner can mark this task Completed. Please mark your own part Done under Assigned Team Members instead.",
            },
            { status: 403 }
          );
        }
        statusName = st.name;
        statusSlug = st.slug;
        updates.completed_at = st.is_terminal ? new Date().toISOString() : null;
      }
    }

    const { data: updatedTask, error } = await supabase
      .from("tasks")
      .update(updates)
      .eq("id", id)
      .select("*, assignees:task_assignees(user_id)")
      .single();

    if (error || !updatedTask) {
      return NextResponse.json(
        { error: error?.message ?? "Update failed" },
        { status: 400 }
      );
    }

    const assigneeIds = ((updatedTask.assignees as Array<{ user_id: string }>) ?? [])
      .map((a) => a.user_id)
      .filter((uid) => uid !== profile.id);

    // Run activity log & Email/Google Chat/In-App alerts in the background so status changes return in ~150ms
    after(async () => {
      await supabase.from("activity_logs").insert({
        organization_id: profile.organization_id,
        actor_id: profile.id,
        entity_type: "task",
        entity_id: id,
        action: statusName ? "status_changed" : "task_updated",
        summary: statusName
          ? `Moved ${updatedTask.task_number} to ${statusName}`
          : `Updated task ${updatedTask.task_number}`,
        metadata: updates,
      });

      if (statusName) {
        // Automatically sync linked Department Request status with the designer/editor's live task status
        if (updatedTask.source_request_id) {
          let syncedReqStatus: string | null = null;
          if (statusSlug === "completed" || Boolean(updates.completed_at)) {
            syncedReqStatus = "delivered";
          } else if (statusSlug === "under_review") {
            syncedReqStatus = "under_review";
          } else if (statusSlug === "revision_required") {
            syncedReqStatus = "revision_required";
          } else if (statusSlug === "in_progress" || statusSlug === "to_do") {
            syncedReqStatus = "in_production";
          }
          if (syncedReqStatus) {
            await supabase
              .from("department_requests")
              .update({
                status: syncedReqStatus,
                ...(syncedReqStatus === "delivered"
                  ? { delivered_at: new Date().toISOString() }
                  : {}),
              })
              .eq("id", updatedTask.source_request_id)
              .eq("organization_id", profile.organization_id);
          }
        }

        const notifType =
          statusSlug === "revision_required" ? "revision_requested" : "task_approved";

        if (isManagerOrAdmin(profile)) {
          if (assigneeIds.length > 0) {
            await dispatchNotification({
              organizationId: profile.organization_id,
              userIds: assigneeIds,
              type: notifType,
              title: `Status Updated (${statusName}): ${updatedTask.task_number}`,
              body: `${profile.full_name} changed "${updatedTask.title}" (${updatedTask.task_number}) to ${statusName}.`,
              entityType: "task",
              entityId: id,
            });
          }
        } else {
          const { data: orgProfiles } = await supabase
            .from("profiles")
            .select("id, role:roles(slug)")
            .eq("organization_id", profile.organization_id)
            .eq("status", "active");

          const managerAndOwnerIds = (orgProfiles ?? [])
            .filter((p: { id: string; role?: { slug?: string } | Array<{ slug?: string }> }) => {
              const slug = Array.isArray(p.role) ? p.role[0]?.slug : p.role?.slug;
              return (slug === "owner_admin" || slug === "manager") && p.id !== profile.id;
            })
            .map((p: { id: string }) => p.id);

          const notifyIds = Array.from(
            new Set(
              [
                ...managerAndOwnerIds,
                updatedTask.created_by && updatedTask.created_by !== profile.id
                  ? updatedTask.created_by
                  : null,
              ].filter(Boolean) as string[]
            )
          );

          if (notifyIds.length > 0) {
            await dispatchNotification({
              organizationId: profile.organization_id,
              userIds: notifyIds,
              type: notifType,
              title: `Status Updated (${statusName}): ${updatedTask.task_number}`,
              body: `${profile.full_name} changed the status of "${updatedTask.title}" (${updatedTask.task_number}) to ${statusName}.`,
              entityType: "task",
              entityId: id,
            });
          }
        }
      }
    });

    return NextResponse.json({ task: updatedTask });
  } catch (err) {
    console.error("Task PATCH error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const profile = await getCurrentProfile();
  if (!can(profile, "delete_task")) {
    return NextResponse.json({ error: "Admin permission required" }, { status: 403 });
  }

  const supabase = await getWriteClient();
  const { error } = await supabase
    .from("tasks")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id)
    .eq("organization_id", profile!.organization_id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await supabase.from("activity_logs").insert({
    organization_id: profile!.organization_id,
    actor_id: profile!.id,
    entity_type: "task",
    entity_id: id,
    action: "task_archived",
    summary: "Archived task",
  });

  return NextResponse.json({ ok: true });
}
