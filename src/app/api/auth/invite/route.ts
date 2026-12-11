import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { can } from "@/lib/permissions/rbac";
import { sendInvitationEmail } from "@/lib/notifications/dispatcher";

const inviteSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(120),
  roleId: z.string().uuid(),
  departmentId: z.string().uuid().optional().nullable(),
  designation: z.string().max(120).optional(),
});

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!can(profile, "invite_members")) {
      return NextResponse.json({ error: "Admin permission required" }, { status: 403 });
    }

    const parsed = inviteSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid input" },
        { status: 400 }
      );
    }

    const { email, fullName, roleId, departmentId, designation } = parsed.data;
    const normalizedEmail = email.trim().toLowerCase();
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const admin = createAdminClient();
    const { data: role } = await admin
      .from("roles")
      .select("id, name")
      .eq("id", roleId)
      .single();

    if (!role) {
      return NextResponse.json({ error: "Selected role not found" }, { status: 400 });
    }

    const { error: insertError } = await admin.from("invitations").insert({
      organization_id: profile!.organization_id,
      email: normalizedEmail,
      full_name: fullName.trim(),
      role_id: roleId,
      department_id: departmentId || null,
      designation: designation?.trim() || null,
      token_hash: tokenHash,
      invited_by: profile!.id,
      expires_at: expiresAt,
      status: "pending",
    });

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 400 });
    }

    const requestOrigin = new URL(request.url).origin;
    const baseUrl = requestOrigin || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const inviteUrl = `${baseUrl}/accept-invite?token=${rawToken}`;

    const emailResult = await sendInvitationEmail({
      toEmail: normalizedEmail,
      fullName,
      inviteUrl,
      roleName: role.name,
    });

    await admin.from("activity_logs").insert({
      organization_id: profile!.organization_id,
      actor_id: profile!.id,
      entity_type: "invitation",
      entity_id: profile!.id,
      action: "member_invited",
      summary: `Invited ${fullName} (${normalizedEmail}) as ${role.name}`,
      metadata: { email: normalizedEmail, role: role.name },
    });

    return NextResponse.json({
      ok: true,
      inviteUrl,
      emailSent: emailResult.sent,
    });
  } catch (err) {
    console.error("Invite error:", err);
    return NextResponse.json({ error: "Failed to create invitation" }, { status: 500 });
  }
}
