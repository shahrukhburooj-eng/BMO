import { after, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchNotification, sendEmailDirect } from "@/lib/notifications/dispatcher";

const publicReqSchema = z.object({
  token: z.string().min(6),
  title: z.string().min(3).max(180),
  departmentId: z.preprocess(
    (v) => (v === "" ? null : v),
    z.string().uuid().nullable().optional()
  ),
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

// Load active departments for the public request portal dropdown
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token");
    if (!token) {
      return NextResponse.json({ error: "Token required" }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: portalToken } = await admin
      .from("request_portal_tokens")
      .select("organization_id, department_id, is_active, expires_at")
      .eq("token", token)
      .eq("is_active", true)
      .maybeSingle();

    if (!portalToken) {
      return NextResponse.json({ error: "Invalid portal link" }, { status: 403 });
    }
    if (portalToken.expires_at && new Date(portalToken.expires_at).getTime() < Date.now()) {
      return NextResponse.json({ error: "Portal link expired" }, { status: 403 });
    }

    const { data: departments } = await admin
      .from("departments")
      .select("id, name")
      .eq("organization_id", portalToken.organization_id)
      .eq("is_active", true)
      .order("name");

    return NextResponse.json({
      departments: departments ?? [],
      defaultDepartmentId: portalToken.department_id ?? null,
    });
  } catch (err) {
    console.error("Public portal GET error:", err);
    return NextResponse.json({ error: "Failed to load departments" }, { status: 500 });
  }
}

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

    const resolvedDeptId = d.departmentId ?? portalToken.department_id ?? null;

    const { data: created, error } = await admin
      .from("department_requests")
      .insert({
        organization_id: portalToken.organization_id,
        department_id: resolvedDeptId,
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

    // Background notifications to Owner, Managers, target department, and requester confirmation
    after(async () => {
      try {
        const { data: allProfiles } = await admin
          .from("profiles")
          .select("id, email, department_id, role:roles(slug)")
          .eq("organization_id", portalToken.organization_id)
          .eq("status", "active");

        const targetIds = new Set<string>();
        const notifiedEmails = new Set<string>();

        for (const p of (allProfiles ?? []) as Array<{
          id: string;
          email: string;
          department_id: string | null;
          role?: { slug?: string } | Array<{ slug?: string }>;
        }>) {
          const slug = Array.isArray(p.role) ? p.role[0]?.slug : p.role?.slug;
          const isOwnerOrManager = slug === "owner_admin" || slug === "manager";
          const isSameDept = Boolean(resolvedDeptId) && p.department_id === resolvedDeptId;
          if (isOwnerOrManager || isSameDept) {
            targetIds.add(p.id);
            if (p.email) notifiedEmails.add(p.email.toLowerCase());
          }
        }

        if (targetIds.size > 0) {
          await dispatchNotification({
            organizationId: portalToken.organization_id,
            userIds: Array.from(targetIds),
            type: "department_request_received",
            title: `Portal Request ${created.request_number}: ${created.title}`,
            body: `From ${created.department_name} (${created.requester_name}) | ${created.category} | Priority: ${created.priority.toUpperCase()} | Due: ${created.delivery_date}.`,
            entityType: "department_request",
            entityId: created.id,
          });
        }

        if (
          created.requester_email &&
          !notifiedEmails.has(created.requester_email.toLowerCase())
        ) {
          await sendEmailDirect({
            toEmail: created.requester_email,
            subject: `[Burooj Workspace] Request Received: ${created.request_number} — ${created.title}`,
            html: `
              <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
                <h2 style="color:#4f46e5;margin:0 0 12px;">Request Received (${created.request_number})</h2>
                <p style="color:#334155;line-height:1.6;">
                  Assalamu Alaikum ${created.requester_name},<br/>
                  Your request <strong>"${created.title}"</strong> (${created.category}) for <strong>${created.department_name}</strong> has been received.<br/>
                  Requested Delivery Date: <strong>${created.delivery_date}</strong>.
                </p>
              </div>
            `,
          });
        }
      } catch (err) {
        console.error("Public request notification error:", err);
      }
    });

    return NextResponse.json(
      { ok: true, requestNumber: created.request_number, requestId: created.id },
      { status: 201 }
    );
  } catch (err) {
    console.error("Public request portal error:", err);
    return NextResponse.json({ error: "Submission failed" }, { status: 500 });
  }
}
