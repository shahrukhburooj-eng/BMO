import { after, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/supabase/server";
import { getWriteClient } from "@/lib/supabase/write-client";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchNotification, sendEmailDirect } from "@/lib/notifications/dispatcher";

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
    // Resolve department name if departmentId was chosen
    let resolvedDeptName = d.departmentName?.trim() || profile.department?.name || null;
    if (d.departmentId && !d.departmentName) {
      const { data: deptRow } = await supabase
        .from("departments")
        .select("name")
        .eq("id", d.departmentId)
        .maybeSingle();
      if (deptRow?.name) resolvedDeptName = deptRow.name;
    }

    const { data: created, error } = await supabase
      .from("department_requests")
      .insert({
        organization_id: profile.organization_id,
        title: d.title.trim(),
        department_id: d.departmentId || profile.department_id || null,
        department_name: resolvedDeptName,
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

    // Background notifications: In-App + Email + Google Chat to Owner, Managers, and target department members
    after(async () => {
      try {
        const admin = createAdminClient();
        const { data: allProfiles } = await admin
          .from("profiles")
          .select("id, email, department_id, role:roles(slug)")
          .eq("organization_id", profile.organization_id)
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
          const isSameDepartment =
            Boolean(created.department_id) &&
            p.department_id === created.department_id &&
            p.id !== profile.id;

          if (isOwnerOrManager || isSameDepartment) {
            targetIds.add(p.id);
            if (p.email) notifiedEmails.add(p.email.toLowerCase());
          }
        }

        if (targetIds.size > 0) {
          await dispatchNotification({
            organizationId: profile.organization_id,
            userIds: Array.from(targetIds),
            type: "department_request_received",
            title: `New Department Request: ${created.request_number} — ${created.title}`,
            body: `Department: ${created.department_name ?? "Internal"} | Category: ${
              created.category
            } | Priority: ${created.priority.toUpperCase()} | Delivery: ${
              created.delivery_date
            } | From: ${created.requester_name}.\n\nBrief: ${created.brief.slice(0, 260)}`,
            entityType: "department_request",
            entityId: created.id,
          });
        }

        // Send confirmation email to the requesting department email if not already emailed above
        if (
          created.requester_email &&
          !notifiedEmails.has(created.requester_email.toLowerCase())
        ) {
          await sendEmailDirect({
            toEmail: created.requester_email,
            subject: `[Burooj Workspace] Request Received: ${created.request_number} — ${created.title}`,
            html: `
              <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
                <h2 style="color:#4f46e5;margin:0 0 12px;">Request Submitted (${created.request_number})</h2>
                <p style="color:#334155;line-height:1.6;">
                  Assalamu Alaikum ${created.requester_name},<br/>
                  Your request <strong>"${created.title}"</strong> (${created.category}) for <strong>${
                    created.department_name ?? "your department"
                  }</strong> has been submitted to the Marketing &amp; Media team.<br/>
                  Requested Delivery Date: <strong>${created.delivery_date}</strong>.
                </p>
              </div>
            `,
          });
        }
      } catch (err) {
        console.error("Department request notification error:", err);
      }
    });

    return NextResponse.json({ request: created }, { status: 201 });
  } catch (err) {
    console.error("Department request POST error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
