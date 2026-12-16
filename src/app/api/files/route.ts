import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const contentType = request.headers.get("content-type") ?? "";
    const supabase = await getWriteClient();

    // Support attaching external links (Google Drive, Canva, Frame.io, YouTube, etc.)
    if (contentType.includes("application/json")) {
      const body = await request.json();
      const rawUrl = String(body.url ?? "").trim();
      const entityType = String(body.entityType ?? "task");
      const entityId = String(body.entityId ?? "");
      const rawLabel = String(body.label ?? "").trim();

      if (!entityId) {
        return NextResponse.json({ error: "Target ID required" }, { status: 400 });
      }
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(rawUrl);
        if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
          throw new Error("Invalid protocol");
        }
      } catch {
        return NextResponse.json(
          { error: "Please enter a valid http:// or https:// link" },
          { status: 400 }
        );
      }

      const defaultLabel = parsedUrl.hostname.includes("drive.google.com")
        ? "Google Drive Link"
        : parsedUrl.hostname.replace(/^www\./, "");
      const fileName = (rawLabel || defaultLabel).slice(0, 180);

      if (entityType === "project") {
        const { data, error } = await supabase
          .from("project_attachments")
          .insert({
            project_id: entityId,
            storage_path: parsedUrl.toString(),
            file_name: fileName,
            mime_type: "text/uri-list",
            file_size_bytes: 0,
            uploaded_by: profile.id,
          })
          .select("*")
          .single();
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ attachment: data }, { status: 201 });
      }

      const { data, error } = await supabase
        .from("task_attachments")
        .insert({
          task_id: entityId,
          comment_id: null,
          storage_path: parsedUrl.toString(),
          file_name: fileName,
          mime_type: "text/uri-list",
          file_size_bytes: 0,
          uploaded_by: profile.id,
        })
        .select("*")
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 400 });

      await supabase.from("activity_logs").insert({
        organization_id: profile.organization_id,
        actor_id: profile.id,
        entity_type: "task",
        entity_id: entityId,
        action: "file_uploaded",
        summary: `${profile.full_name} attached link "${fileName}"`,
      });

      return NextResponse.json({ attachment: data }, { status: 201 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const entityType = String(formData.get("entityType") ?? "task");
    const entityId = String(formData.get("entityId") ?? "");
    const commentId = formData.get("commentId") ? String(formData.get("commentId")) : null;

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "Select a valid file" }, { status: 400 });
    }
    if (!entityId) {
      return NextResponse.json({ error: "Target ID required" }, { status: 400 });
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 150);
    const storagePath = `${profile.organization_id}/${entityType}/${entityId}/${Date.now()}_${safeName}`;

    const buffer = await file.arrayBuffer();

    const { error: uploadError } = await supabase.storage
      .from("workspace-files")
      .upload(storagePath, buffer, {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 400 });
    }

    if (entityType === "project") {
      const { data, error } = await supabase
        .from("project_attachments")
        .insert({
          project_id: entityId,
          storage_path: storagePath,
          file_name: file.name,
          mime_type: file.type || "application/octet-stream",
          file_size_bytes: file.size,
          uploaded_by: profile.id,
        })
        .select("*")
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ attachment: data }, { status: 201 });
    }

    const { data, error } = await supabase
      .from("task_attachments")
      .insert({
        task_id: entityId,
        comment_id: commentId,
        storage_path: storagePath,
        file_name: file.name,
        mime_type: file.type || "application/octet-stream",
        file_size_bytes: file.size,
        uploaded_by: profile.id,
      })
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await supabase.from("activity_logs").insert({
      organization_id: profile.organization_id,
      actor_id: profile.id,
      entity_type: "task",
      entity_id: entityId,
      action: "file_uploaded",
      summary: `${profile.full_name} uploaded "${file.name}"`,
    });

    return NextResponse.json({ attachment: data }, { status: 201 });
  } catch (err) {
    console.error("File upload error:", err);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const profile = await getCurrentProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const path = searchParams.get("path");
  if (!path) {
    return NextResponse.json({ error: "File path required" }, { status: 400 });
  }

  if (path.startsWith("http://") || path.startsWith("https://")) {
    return NextResponse.json({ url: path });
  }

  const supabase = await getWriteClient();
  const { data, error } = await supabase.storage
    .from("workspace-files")
    .createSignedUrl(path, 300);

  if (error || !data?.signedUrl) {
    return NextResponse.json(
      { error: error?.message ?? "Unable to generate signed URL" },
      { status: 400 }
    );
  }

  return NextResponse.json({ url: data.signedUrl });
}
