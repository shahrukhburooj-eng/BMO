import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";
import { can } from "@/lib/permissions/rbac";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const profile = await getCurrentProfile();
  if (!can(profile, "edit_project")) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }

  const body = await request.json();
  const allowed: Record<string, unknown> = {};
  for (const key of [
    "name",
    "description",
    "category_id",
    "department_id",
    "owner_id",
    "start_date",
    "deadline",
    "priority",
    "division",
    "status",
  ]) {
    if (key in body) allowed[key] = body[key];
  }

  const supabase = await getWriteClient();
  const { data: project, error } = await supabase
    .from("projects")
    .update(allowed)
    .eq("id", id)
    .eq("organization_id", profile!.organization_id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await supabase.from("activity_logs").insert({
    organization_id: profile!.organization_id,
    actor_id: profile!.id,
    entity_type: "project",
    entity_id: id,
    action: "project_updated",
    summary: `Updated project "${project.name}"`,
    metadata: allowed,
  });

  return NextResponse.json({ project });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const profile = await getCurrentProfile();
  if (!can(profile, "delete_project")) {
    return NextResponse.json({ error: "Admin permission required" }, { status: 403 });
  }

  const supabase = await getWriteClient();
  // Soft archive to preserve audit history
  const { error } = await supabase
    .from("projects")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id)
    .eq("organization_id", profile!.organization_id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await supabase.from("activity_logs").insert({
    organization_id: profile!.organization_id,
    actor_id: profile!.id,
    entity_type: "project",
    entity_id: id,
    action: "project_archived",
    summary: "Archived project",
  });

  return NextResponse.json({ ok: true });
}
