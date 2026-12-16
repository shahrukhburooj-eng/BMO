import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile || profile.role?.slug !== "owner_admin") {
      return NextResponse.json(
        { error: "Only Owner / Admin can edit workspace forms and dropdown options" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const action = String(body.action ?? "");
    const supabase = await getWriteClient();
    const orgId = profile.organization_id;

    // 1. DEPARTMENTS
    if (action === "add_department") {
      const name = String(body.name ?? "").trim();
      if (name.length < 2) {
        return NextResponse.json({ error: "Department name is required" }, { status: 400 });
      }
      const { data, error } = await supabase
        .from("departments")
        .insert({
          organization_id: orgId,
          name,
          description: String(body.description ?? "").trim() || null,
          is_active: true,
        })
        .select("*")
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ item: data }, { status: 201 });
    }

    if (action === "update_department") {
      const id = String(body.id ?? "");
      const name = String(body.name ?? "").trim();
      if (!id || name.length < 2) {
        return NextResponse.json({ error: "Valid ID and name required" }, { status: 400 });
      }
      const { data, error } = await supabase
        .from("departments")
        .update({
          name,
          description: String(body.description ?? "").trim() || null,
        })
        .eq("id", id)
        .eq("organization_id", orgId)
        .select("*")
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ item: data });
    }

    if (action === "delete_department") {
      const id = String(body.id ?? "");
      const { error } = await supabase
        .from("departments")
        .update({ is_active: false })
        .eq("id", id)
        .eq("organization_id", orgId);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true });
    }

    // 2. PROJECT CATEGORIES
    if (action === "add_category") {
      const name = String(body.name ?? "").trim();
      if (name.length < 2) {
        return NextResponse.json({ error: "Category name is required" }, { status: 400 });
      }
      const { data, error } = await supabase
        .from("project_categories")
        .insert({
          organization_id: orgId,
          name,
          color: String(body.color ?? "#6366f1"),
          sort_order: Number(body.sortOrder ?? 50),
          is_active: true,
        })
        .select("*")
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ item: data }, { status: 201 });
    }

    if (action === "update_category") {
      const id = String(body.id ?? "");
      const name = String(body.name ?? "").trim();
      if (!id || name.length < 2) {
        return NextResponse.json({ error: "Valid ID and name required" }, { status: 400 });
      }
      const { data, error } = await supabase
        .from("project_categories")
        .update({
          name,
          ...(body.color ? { color: String(body.color) } : {}),
        })
        .eq("id", id)
        .eq("organization_id", orgId)
        .select("*")
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ item: data });
    }

    if (action === "delete_category") {
      const id = String(body.id ?? "");
      const { error } = await supabase
        .from("project_categories")
        .update({ is_active: false })
        .eq("id", id)
        .eq("organization_id", orgId);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true });
    }

    // 3. TASK STATUSES
    if (action === "add_status") {
      const name = String(body.name ?? "").trim();
      if (name.length < 2) {
        return NextResponse.json({ error: "Status name is required" }, { status: 400 });
      }
      const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "");
      const { data, error } = await supabase
        .from("task_statuses")
        .insert({
          organization_id: orgId,
          name,
          slug: slug || `status_${Date.now()}`,
          color: String(body.color ?? "#6366f1"),
          sort_order: Number(body.sortOrder ?? 50),
          is_active: true,
        })
        .select("*")
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ item: data }, { status: 201 });
    }

    if (action === "update_status") {
      const id = String(body.id ?? "");
      const name = String(body.name ?? "").trim();
      if (!id || name.length < 2) {
        return NextResponse.json({ error: "Valid ID and name required" }, { status: 400 });
      }
      const { data, error } = await supabase
        .from("task_statuses")
        .update({
          name,
          ...(body.color ? { color: String(body.color) } : {}),
        })
        .eq("id", id)
        .eq("organization_id", orgId)
        .select("*")
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ item: data });
    }

    if (action === "delete_status") {
      const id = String(body.id ?? "");
      const { error } = await supabase
        .from("task_statuses")
        .update({ is_active: false })
        .eq("id", id)
        .eq("organization_id", orgId)
        .eq("is_default", false)
        .eq("is_terminal", false);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true });
    }

    // 4. FORM FIELDS & REQUIREMENTS (stored in organizations.settings.formConfig)
    if (action === "save_form_config") {
      const { data: org } = await supabase
        .from("organizations")
        .select("settings")
        .eq("id", orgId)
        .single();

      const nextSettings = {
        ...((org?.settings as Record<string, unknown>) ?? {}),
        formConfig: body.formConfig,
      };

      const { error } = await supabase
        .from("organizations")
        .update({ settings: nextSettings })
        .eq("id", orgId);

      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, formConfig: body.formConfig });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    console.error("Workspace settings API error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
