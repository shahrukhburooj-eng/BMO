import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";
import { can } from "@/lib/permissions/rbac";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

const createProjectSchema = z.object({
  name: z.string().min(2).max(160),
  description: z.string().max(4000).optional().nullable(),
  categoryId: z.string().uuid().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  ownerId: z.string().uuid().optional().nullable(),
  startDate: z.string().optional().nullable(),
  deadline: z.string().optional().nullable(),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  division: z.enum(["media", "marketing"]).default("marketing"),
  status: z
    .enum(["planning", "not_started", "active", "on_hold", "completed", "cancelled"])
    .default("planning"),
  memberIds: z.array(z.string().uuid()).optional().default([]),
});

export async function GET() {
  const profile = await getCurrentProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .select(
      "*, category:project_categories(*), owner:profiles!projects_owner_id_fkey(id, full_name, avatar_url, designation), department:departments(id, name), tasks(id, status:task_statuses(is_terminal), archived_at)"
    )
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ projects: data ?? [] });
}

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!can(profile, "create_project")) {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 });
    }

    const parsed = createProjectSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid project data" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const code =
      "PRJ-" +
      Math.floor(1000 + Math.random() * 9000).toString();

    const supabase = await getWriteClient();
    const { data: project, error } = await supabase
      .from("projects")
      .insert({
        organization_id: profile!.organization_id,
        code,
        name: d.name.trim(),
        description: d.description?.trim() || null,
        category_id: d.categoryId || null,
        department_id: d.departmentId || null,
        owner_id: d.ownerId || profile!.id,
        start_date: d.startDate || null,
        deadline: d.deadline || null,
        priority: d.priority,
        division: d.division,
        status: d.status,
        created_by: profile!.id,
      })
      .select("*")
      .single();

    if (error || !project) {
      return NextResponse.json(
        { error: error?.message ?? "Could not create project" },
        { status: 400 }
      );
    }

    const memberSet = new Set([profile!.id, d.ownerId ?? profile!.id, ...d.memberIds]);
    await supabase.from("project_members").insert(
      Array.from(memberSet).map((uid) => ({
        project_id: project.id,
        user_id: uid,
        project_role: uid === project.owner_id ? "owner" : "member",
      }))
    );

    await supabase.from("activity_logs").insert({
      organization_id: profile!.organization_id,
      actor_id: profile!.id,
      entity_type: "project",
      entity_id: project.id,
      action: "project_created",
      summary: `Created project "${project.name}" (${project.code})`,
      metadata: { code: project.code, status: project.status },
    });

    const notifyIds = Array.from(memberSet).filter((id) => id !== profile!.id);
    if (notifyIds.length) {
      await dispatchNotification({
        organizationId: profile!.organization_id,
        userIds: notifyIds,
        type: "project_added",
        title: `Added to project: ${project.name}`,
        body: `${profile!.full_name} added you to project "${project.name}".${
          project.deadline ? ` Deadline: ${project.deadline}.` : ""
        }`,
        entityType: "project",
        entityId: project.id,
      });
    }

    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    console.error("Create project error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
