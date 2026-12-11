import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

const acceptSchema = z.object({
  token: z.string().min(16),
  fullName: z.string().min(2).max(120),
  phone: z.string().max(40).optional(),
  whatsappNumber: z.string().max(40).optional(),
  password: z.string().min(8).max(128),
});

export async function POST(request: Request) {
  try {
    const parsed = acceptSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid input" },
        { status: 400 }
      );
    }

    const { token, fullName, phone, whatsappNumber, password } = parsed.data;
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

    const admin = createAdminClient();
    const { data: invite } = await admin
      .from("invitations")
      .select("*")
      .eq("token_hash", tokenHash)
      .eq("status", "pending")
      .maybeSingle();

    if (!invite) {
      return NextResponse.json(
        { error: "This invitation is invalid or has already been used." },
        { status: 400 }
      );
    }

    if (new Date(invite.expires_at).getTime() < Date.now()) {
      await admin
        .from("invitations")
        .update({ status: "expired" })
        .eq("id", invite.id);
      return NextResponse.json(
        { error: "This invitation has expired. Ask your admin for a new one." },
        { status: 400 }
      );
    }

    const { data: createdUser, error: authError } =
      await admin.auth.admin.createUser({
        email: invite.email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName.trim() },
      });

    if (authError || !createdUser.user) {
      return NextResponse.json(
        { error: authError?.message ?? "Unable to create user account" },
        { status: 400 }
      );
    }

    const userId = createdUser.user.id;

    const { error: profileError } = await admin.from("profiles").insert({
      id: userId,
      organization_id: invite.organization_id,
      role_id: invite.role_id,
      department_id: invite.department_id,
      full_name: fullName.trim(),
      email: invite.email,
      phone: phone?.trim() || null,
      whatsapp_number: whatsappNumber?.trim() || null,
      designation: invite.designation || null,
      status: "active",
    });

    if (profileError) {
      await admin.auth.admin.deleteUser(userId);
      return NextResponse.json({ error: profileError.message }, { status: 400 });
    }

    await admin.from("notification_preferences").insert({
      user_id: userId,
      in_app_enabled: true,
      email_enabled: true,
      whatsapp_enabled: Boolean(whatsappNumber?.trim()),
    });

    await admin
      .from("invitations")
      .update({ status: "accepted", accepted_at: new Date().toISOString() })
      .eq("id", invite.id);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Accept invite error:", err);
    return NextResponse.json(
      { error: "Failed to activate account" },
      { status: 500 }
    );
  }
}
