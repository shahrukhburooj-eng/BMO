import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: taskId } = await context.params;
  const profile = await getCurrentProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const text = String(body.body ?? "").trim();
  const mentions: string[] = Array.isArray(body.mentions) ? body.mentions : [];
  if (!text) {
    return NextResponse.json({ error: "Comment cannot be empty" }, { status: 400 });
  }

  const supabase = await getWriteClient();
  const { data: comment, error } = await supabase
    .from("task_comments")
    .insert({
      task_id: taskId,
      parent_comment_id: body.parentCommentId || null,
      author_id: profile.id,
      body: text,
      mentions,
    })
    .select("*, author:profiles(id, full_name, avatar_url, designation)")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await supabase.from("activity_logs").insert({
    organization_id: profile.organization_id,
    actor_id: profile.id,
    entity_type: "task",
    entity_id: taskId,
    action: "comment_added",
    summary: `${profile.full_name} commented on task`,
    metadata: { preview: text.slice(0, 120) },
  });

  const { data: task } = await supabase
    .from("tasks")
    .select("task_number, title, assignees:task_assignees(user_id)")
    .eq("id", taskId)
    .single();

  if (task) {
    const notifyUsers = new Set<string>(mentions);
    for (const a of (task.assignees as Array<{ user_id: string }>) ?? []) {
      notifyUsers.add(a.user_id);
    }
    notifyUsers.delete(profile.id);

    if (notifyUsers.size > 0) {
      await dispatchNotification({
        organizationId: profile.organization_id,
        userIds: Array.from(notifyUsers),
        type: mentions.length > 0 ? "mention" : "new_comment",
        title: `New Comment on ${task.task_number}: ${task.title}`,
        body: `${profile.full_name}: "${text.slice(0, 180)}"`,
        entityType: "task",
        entityId: taskId,
      });
    }
  }

  return NextResponse.json({ comment }, { status: 201 });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await context.params;
  const profile = await getCurrentProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const commentId = searchParams.get("commentId");
  if (!commentId) return NextResponse.json({ error: "commentId required" }, { status: 400 });

  const supabase = await getWriteClient();
  const { error } = await supabase
    .from("task_comments")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", commentId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
