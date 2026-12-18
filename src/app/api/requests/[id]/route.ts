import { after, NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";
import { can } from "@/lib/permissions/rbac";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const profile = await getCurrentProfile();
    if (!can(profile, "manage_department_requests")) {
      return NextResponse.json({ error: "Manager permission required" }, { status: 403 });
    }

    const body = await request.json();
    const supabase = await getWriteClient();

    const { data: reqRecord } = await supabase
      .from("department_requests")
      .select("*")
      .eq("id", id)
      .eq("organization_id", profile!.organization_id)
      .single();

    if (!reqRecord) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }

    // Action: Convert approved request into a Task (and optionally a Project)
    if (body.action === "convert_to_task") {
      const assigneeIds: string[] = Array.isArray(body.assigneeIds) ? body.assigneeIds : [];
      let projectId: string | null = body.projectId || null;

      // Auto-match project belonging to this department if none was explicitly picked
      if (!projectId && !body.createProject && reqRecord.department_id) {
        const { data: deptProj } = await supabase
          .from("projects")
          .select("id")
          .eq("organization_id", profile!.organization_id)
          .eq("department_id", reqRecord.department_id)
          .is("archived_at", null)
          .limit(1)
          .maybeSingle();
        if (deptProj?.id) projectId = deptProj.id;
      }

      if (body.createProject) {
        const code = "REQ-" + Math.floor(1000 + Math.random() * 9000);
        const { data: newProj, error: projErr } = await supabase
          .from("projects")
          .insert({
            organization_id: profile!.organization_id,
            code,
            name: reqRecord.title,
            description: reqRecord.brief,
            department_id: reqRecord.department_id,
            owner_id: profile!.id,
            deadline: reqRecord.delivery_date,
            priority: reqRecord.priority,
            status: "active",
            source_request_id: reqRecord.id,
            created_by: profile!.id,
          })
          .select("id")
          .single();
        if (projErr) return NextResponse.json({ error: projErr.message }, { status: 400 });
        projectId = newProj.id;
      }

      const { data: defaultStatus } = await supabase
        .from("task_statuses")
        .select("id")
        .eq("organization_id", profile!.organization_id)
        .eq("slug", "to_do")
        .limit(1)
        .single();

      const { data: newTask, error: taskErr } = await supabase
        .from("tasks")
        .insert({
          organization_id: profile!.organization_id,
          project_id: projectId,
          title: `[${reqRecord.request_number}] ${reqRecord.title}`,
          description: `${reqRecord.brief}\n\nRequired Content:\n${
            reqRecord.required_content ?? "—"
          }\n\nAdditional Instructions:\n${reqRecord.additional_instructions ?? "—"}`,
          category: reqRecord.category,
          priority: reqRecord.priority,
          status_id: defaultStatus?.id,
          created_by: profile!.id,
          owner_id: assigneeIds[0] ?? profile!.id,
          due_date: reqRecord.delivery_date,
          estimated_hours: Number(body.estimatedHours ?? 2),
          source_request_id: reqRecord.id,
        })
        .select("*")
        .single();

      if (taskErr || !newTask) {
        return NextResponse.json(
          { error: taskErr?.message ?? "Failed to create task" },
          { status: 400 }
        );
      }

      if (assigneeIds.length) {
        await supabase.from("task_assignees").insert(
          assigneeIds.map((uid) => ({
            task_id: newTask.id,
            user_id: uid,
            assigned_by: profile!.id,
          }))
        );
      }

      await supabase
        .from("department_requests")
        .update({
          status: "in_production",
          reviewed_by: profile!.id,
          converted_project_id: projectId,
          converted_task_id: newTask.id,
        })
        .eq("id", id);

      after(async () => {
        if (assigneeIds.length) {
          await dispatchNotification({
            organizationId: profile!.organization_id,
            userIds: assigneeIds,
            type: "task_assigned",
            title: `Department Request Task: ${newTask.task_number}`,
            body: `Converted from ${reqRecord.request_number} (${reqRecord.department_name ?? "Department"} · ${reqRecord.category}). Deadline: ${reqRecord.delivery_date}.`,
            entityType: "task",
            entityId: newTask.id,
          });
        }
        await supabase.from("activity_logs").insert({
          organization_id: profile!.organization_id,
          actor_id: profile!.id,
          entity_type: "department_request",
          entity_id: id,
          action: "request_converted",
          summary: `Converted ${reqRecord.request_number} into task ${newTask.task_number}`,
        });
      });

      return NextResponse.json({ ok: true, task: newTask, projectId });
    }

    // Standard status update (approve, reject, mark delivered, etc.)
    const status = String(body.status ?? reqRecord.status);
    const { data: updated, error } = await supabase
      .from("department_requests")
      .update({
        status,
        reviewed_by: profile!.id,
        review_notes: body.reviewNotes ?? reqRecord.review_notes,
        delivered_at: status === "delivered" ? new Date().toISOString() : reqRecord.delivered_at,
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await supabase.from("activity_logs").insert({
      organization_id: profile!.organization_id,
      actor_id: profile!.id,
      entity_type: "department_request",
      entity_id: id,
      action: "request_status_updated",
      summary: `Marked ${reqRecord.request_number} as ${status}`,
    });

    return NextResponse.json({ request: updated });
  } catch (err) {
    console.error("Request PATCH error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const profile = await getCurrentProfile();
    if (!can(profile, "manage_department_requests")) {
      return NextResponse.json({ error: "Manager or Admin permission required" }, { status: 403 });
    }

    const supabase = await getWriteClient();
    const { data: existing } = await supabase
      .from("department_requests")
      .select("id, request_number, title")
      .eq("id", id)
      .eq("organization_id", profile!.organization_id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }

    const { error } = await supabase
      .from("department_requests")
      .delete()
      .eq("id", id)
      .eq("organization_id", profile!.organization_id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    after(async () => {
      await supabase.from("activity_logs").insert({
        organization_id: profile!.organization_id,
        actor_id: profile!.id,
        entity_type: "department_request",
        entity_id: id,
        action: "request_deleted",
        summary: `${profile!.full_name} deleted request ${existing.request_number} ("${existing.title}")`,
      });
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Request DELETE error:", err);
    return NextResponse.json({ error: "Delete failed" }, { status: 500 });
  }
}
