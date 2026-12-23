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
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const supabase = await getWriteClient();

    const { data: reqRecord } = await supabase
      .from("department_requests")
      .select("*")
      .eq("id", id)
      .eq("organization_id", profile.organization_id)
      .single();

    if (!reqRecord) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }

    const isMgr = can(profile, "manage_department_requests");
    const isRequester = reqRecord.requester_user_id === profile.id;

    // Action: Edit / Update request details (allowed for Manager/Owner AND the requesting department user even after assignment)
    if (body.action === "edit_request") {
      if (!isMgr && !isRequester) {
        return NextResponse.json(
          { error: "Only the requester, Manager, or Owner can edit this request" },
          { status: 403 }
        );
      }

      const nextTitle = String(body.title ?? reqRecord.title).trim();
      const nextBrief = String(body.brief ?? reqRecord.brief).trim();
      const nextCategory = String(body.category ?? reqRecord.category);
      const nextPriority = String(body.priority ?? reqRecord.priority);
      const nextDeliveryDate = String(body.deliveryDate ?? reqRecord.delivery_date);
      const nextRequiredContent =
        body.requiredContent !== undefined
          ? String(body.requiredContent ?? "").trim() || null
          : reqRecord.required_content;
      const nextInstructions =
        body.additionalInstructions !== undefined
          ? String(body.additionalInstructions ?? "").trim() || null
          : reqRecord.additional_instructions;

      if (nextTitle.length < 3 || nextBrief.length < 5) {
        return NextResponse.json(
          { error: "Title and Detailed Brief are required" },
          { status: 400 }
        );
      }

      const { data: updatedReq, error: updErr } = await supabase
        .from("department_requests")
        .update({
          title: nextTitle,
          brief: nextBrief,
          category: nextCategory,
          priority: nextPriority,
          delivery_date: nextDeliveryDate,
          required_content: nextRequiredContent,
          additional_instructions: nextInstructions,
        })
        .eq("id", id)
        .eq("organization_id", profile.organization_id)
        .select("*")
        .single();

      if (updErr || !updatedReq) {
        return NextResponse.json({ error: updErr?.message ?? "Update failed" }, { status: 400 });
      }

      // If already converted into a Task, sync the updated brief/deadline to that Task and notify assignees + Managers
      after(async () => {
        if (reqRecord.converted_task_id) {
          await supabase
            .from("tasks")
            .update({
              title: `[${reqRecord.request_number}] ${nextTitle}`,
              description: `${nextBrief}\n\nRequired Content:\n${
                nextRequiredContent ?? "—"
              }\n\nAdditional Instructions:\n${nextInstructions ?? "—"}`,
              category: nextCategory,
              priority: nextPriority,
              due_date: nextDeliveryDate,
            })
            .eq("id", reqRecord.converted_task_id)
            .eq("organization_id", profile.organization_id);

          const [{ data: assignees }, { data: orgProfiles }] = await Promise.all([
            supabase
              .from("task_assignees")
              .select("user_id")
              .eq("task_id", reqRecord.converted_task_id),
            supabase
              .from("profiles")
              .select("id, role:roles(slug)")
              .eq("organization_id", profile.organization_id)
              .eq("status", "active"),
          ]);

          const notifySet = new Set<string>();
          for (const a of (assignees ?? []) as Array<{ user_id: string }>) {
            if (a.user_id !== profile.id) notifySet.add(a.user_id);
          }
          for (const p of (orgProfiles ?? []) as Array<{
            id: string;
            role?: { slug?: string } | Array<{ slug?: string }>;
          }>) {
            const slug = Array.isArray(p.role) ? p.role[0]?.slug : p.role?.slug;
            if ((slug === "owner_admin" || slug === "manager") && p.id !== profile.id) {
              notifySet.add(p.id);
            }
          }

          if (notifySet.size > 0) {
            await dispatchNotification({
              organizationId: profile.organization_id,
              userIds: Array.from(notifySet),
              type: "revision_requested",
              title: `Request Updated: ${reqRecord.request_number} — ${nextTitle}`,
              body: `${profile.full_name} updated the brief/details for ${reqRecord.request_number}. The linked task has been updated automatically.`,
              entityType: "task",
              entityId: reqRecord.converted_task_id,
            });
          }
        }

        await supabase.from("activity_logs").insert({
          organization_id: profile.organization_id,
          actor_id: profile.id,
          entity_type: "department_request",
          entity_id: id,
          action: "request_updated",
          summary: `${profile.full_name} updated details of ${reqRecord.request_number}`,
        });
      });

      return NextResponse.json({ request: updatedReq });
    }

    if (!isMgr) {
      return NextResponse.json({ error: "Manager permission required" }, { status: 403 });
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

    // If Manager marks the request Delivered, also mark the linked task Completed so both stay in sync
    if (status === "delivered" && reqRecord.converted_task_id) {
      const { data: doneStatus } = await supabase
        .from("task_statuses")
        .select("id")
        .eq("organization_id", profile.organization_id)
        .eq("is_terminal", true)
        .limit(1)
        .maybeSingle();
      if (doneStatus?.id) {
        await supabase
          .from("tasks")
          .update({
            status_id: doneStatus.id,
            completed_at: new Date().toISOString(),
          })
          .eq("id", reqRecord.converted_task_id)
          .eq("organization_id", profile.organization_id);
      }
    }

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
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = await getWriteClient();
    const { data: existing } = await supabase
      .from("department_requests")
      .select("id, request_number, title, requester_user_id, converted_task_id")
      .eq("id", id)
      .eq("organization_id", profile.organization_id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }

    const isMgr = can(profile, "manage_department_requests");
    const isRequester = existing.requester_user_id === profile.id;

    if (!isMgr) {
      if (!isRequester) {
        return NextResponse.json({ error: "Permission denied" }, { status: 403 });
      }
      if (existing.converted_task_id) {
        return NextResponse.json(
          {
            error:
              "This request is already assigned to the Media/Marketing team and cannot be deleted. You can still edit/update its details.",
          },
          { status: 403 }
        );
      }
    }

    const { error } = await supabase
      .from("department_requests")
      .delete()
      .eq("id", id)
      .eq("organization_id", profile.organization_id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    after(async () => {
      await supabase.from("activity_logs").insert({
        organization_id: profile.organization_id,
        actor_id: profile.id,
        entity_type: "department_request",
        entity_id: id,
        action: "request_deleted",
        summary: `${profile.full_name} deleted request ${existing.request_number} ("${existing.title}")`,
      });
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Request DELETE error:", err);
    return NextResponse.json({ error: "Delete failed" }, { status: 500 });
  }
}
