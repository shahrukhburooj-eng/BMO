import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

const publicReqSchema = z.object({
  token: z.string().min(6),
  title: z.string().min(3).max(180),
  departmentName: z.string().min(2).max(120),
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
    const parsed = publicReqSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid submission" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const admin = createAdminClient();

    const { data: portalToken } = await admin
      .from("request_portal_tokens")
      .select("*")
      .eq("token", d.token)
      .eq("is_active", true)
      .maybeSingle();

    if (!portalToken) {
      return NextResponse.json(
        { error: "This request portal link is invalid or inactive." },
        { status: 403 }
      );
    }

    if (portalToken.expires_at && new Date(portalToken.expires_at).getTime() < Date.now()) {
      return NextResponse.json({ error: "This portal link has expired." }, { status: 403 });
    }

    const { data: created, error } = await admin
      .from("department_requests")
      .insert({
        organization_id: portalToken.organization_id,
        department_id: portalToken.department_id,
        department_name: d.departmentName.trim(),
        title: d.title.trim(),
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
        { error: error?.message ?? "Could not save request" },
        { status: 400 }
      );
    }

    const { data: managers } = await admin
      .from("profiles")
      .select("id, role:roles!inner(slug)")
      .eq("organization_id", portalToken.organization_id)
      .in("role.slug", ["owner_admin", "manager"]);

    const managerIds = (managers ?? []).map((m: { id: string }) => m.id);
    if (managerIds.length) {
      await dispatchNotification({
        organizationId: portalToken.organization_id,
        userIds: managerIds,
        type: "department_request_received",
        title: `Portal Request ${created.request_number}: ${created.title}`,
        body: `From ${created.department_name} (${created.requester_name}) | ${created.category} | Due: ${created.delivery_date}.`,
        entityType: "department_request",
        entityId: created.id,
      });
    }

    return NextResponse.json({ ok: true, requestNumber: created.request_number }, { status: 201 });
  } catch (err) {
    console.error("Public request portal error:", err);
    return NextResponse.json({ error: "Submission failed" }, { status: 500 });
  }
}
