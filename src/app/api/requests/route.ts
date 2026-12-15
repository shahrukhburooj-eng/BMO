import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

const requestSchema = z.object({
  title: z.string().min(3).max(180),
  departmentId: z.string().uuid().optional().nullable(),
  departmentName: z.string().max(120).optional(),
  requesterName: z.string().min(2).max(120),
  requesterEmail: z.string().email(),
  requesterPhone: z.string().max(40).optional(),
  category: z.enum([
    "Poster Design",
    "Social Media Post",
    "Carousel",
    "Video Editing",
    "Reel",
    "Event Coverage",
    "Photography",
    "Printing Material",
    "Other",
  ]),
  brief: z.string().min(5).max(5000),
  requiredContent: z.string().max(5000).optional(),
  deliveryDate: z.string().min(8),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  additionalInstructions: z.string().max(3000).optional(),
});

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const parsed = requestSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const supabase = await getWriteClient();
    const { data: created, error } = await supabase
      .from("department_requests")
      .insert({
        organization_id: profile.organization_id,
        title: d.title.trim(),
        department_id: d.departmentId || profile.department_id || null,
        department_name: d.departmentName?.trim() || profile.department?.name || null,
        requester_user_id: profile.id,
        requester_name: d.requesterName.trim(),
        requester_email: d.requesterEmail.trim().toLowerCase(),
        requester_phone: d.requesterPhone?.trim() || null,
        category: d.category,
        brief: d.brief.trim(),
        required_content: d.requiredContent?.trim() || null,
        delivery_date: d.deliveryDate,
        priority: d.priority,
        additional_instructions: d.additionalInstructions?.trim() || null,
        status: "submitted",
      })
      .select("*")
      .single();

    if (error || !created) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to submit request" },
        { status: 400 }
      );
    }

    // Notify Managers & Admins
    try {
      const admin = createAdminClient();
      const { data: managers } = await admin
        .from("profiles")
        .select("id, role:roles!inner(slug)")
        .eq("organization_id", profile.organization_id)
        .in("role.slug", ["owner_admin", "manager"]);

      const managerIds = (managers ?? []).map((m: { id: string }) => m.id);
      if (managerIds.length) {
        await dispatchNotification({
          organizationId: profile.organization_id,
          userIds: managerIds,
          type: "department_request_received",
          title: `New Department Request: ${created.request_number} — ${created.title}`,
          body: `Category: ${created.category} | Delivery: ${created.delivery_date} | From: ${created.requester_name}.`,
          entityType: "department_request",
          entityId: created.id,
        });
      }
    } catch {
      // Non-fatal if service role is absent in local dev
    }

    return NextResponse.json({ request: created }, { status: 201 });
  } catch (err) {
    console.error("Department request POST error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
