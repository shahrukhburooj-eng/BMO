import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { can } from "@/lib/permissions/rbac";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const profile = await getCurrentProfile();
    if (!can(profile, "remove_members")) {
      return NextResponse.json({ error: "Admin permission required" }, { status: 403 });
    }

    if (id === profile!.id) {
      return NextResponse.json(
        { error: "You cannot deactivate your own Admin account" },
        { status: 400 }
      );
    }

    const body = await request.json();
    const updates: Record<string, unknown> = {};
    if (body.status && ["active", "inactive"].includes(body.status)) {
      updates.status = body.status;
    }
    if (body.roleId) updates.role_id = body.roleId;
    if ("designation" in body) {
      updates.designation = String(body.designation ?? "").trim() || null;
    }
    if ("departmentId" in body) {
      updates.department_id = body.departmentId || null;
    }
    if ("whatsappNumber" in body) {
      updates.whatsapp_number = String(body.whatsappNumber ?? "").trim() || null;
    }
    if ("callmebotApiKey" in body) {
      updates.callmebot_apikey = String(body.callmebotApiKey ?? "").trim() || null;
    }
    if (body.weeklyCapacityHours !== undefined) {
      const hrs = Number(body.weeklyCapacityHours);
      if (!Number.isNaN(hrs) && hrs >= 1 && hrs <= 168) {
        updates.weekly_capacity_hours = hrs;
      }
    }
    if (typeof body.canCreateProjects === "boolean") {
      updates.can_create_projects = body.canCreateProjects;
    }
    if (typeof body.canAssignTasks === "boolean") {
      updates.can_assign_tasks = body.canAssignTasks;
    }

    const admin = createAdminClient();
    const { data: updated, error } = await admin
      .from("profiles")
      .update(updates)
      .eq("id", id)
      .eq("organization_id", profile!.organization_id)
      .select("id, full_name, status")
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: error?.message ?? "Member not found" },
        { status: 400 }
      );
    }

    await admin.from("activity_logs").insert({
      organization_id: profile!.organization_id,
      actor_id: profile!.id,
      entity_type: "profile",
      entity_id: id,
      action: updated.status === "inactive" ? "member_deactivated" : "member_updated",
      summary: `${profile!.full_name} set ${updated.full_name} to ${updated.status}`,
    });

    return NextResponse.json({ member: updated });
  } catch (err) {
    console.error("Team PATCH error:", err);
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
    if (!can(profile, "remove_members")) {
      return NextResponse.json({ error: "Admin permission required" }, { status: 403 });
    }

    if (id === profile!.id) {
      return NextResponse.json(
        { error: "You cannot delete your own Admin account" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: target } = await admin
      .from("profiles")
      .select("id, full_name, email")
      .eq("id", id)
      .eq("organization_id", profile!.organization_id)
      .maybeSingle();

    if (!target) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const { error: deleteErr } = await admin.auth.admin.deleteUser(id);
    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 400 });
    }

    await admin.from("activity_logs").insert({
      organization_id: profile!.organization_id,
      actor_id: profile!.id,
      entity_type: "profile",
      entity_id: profile!.id,
      action: "member_deleted",
      summary: `${profile!.full_name} permanently removed ${target.full_name} (${target.email})`,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Team DELETE error:", err);
    return NextResponse.json({ error: "Failed to delete member" }, { status: 500 });
  }
}
