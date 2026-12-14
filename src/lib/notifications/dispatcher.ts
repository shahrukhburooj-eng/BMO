import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasServiceRoleKey } from "@/lib/supabase/config";

export interface NotificationPayload {
  organizationId: string;
  userIds: string[];
  type:
    | "task_assigned"
    | "task_reassigned"
    | "deadline_approaching"
    | "task_overdue"
    | "new_comment"
    | "mention"
    | "revision_requested"
    | "task_approved"
    | "project_added"
    | "department_request_received";
  title: string;
  body: string;
  entityType?: string;
  entityId?: string;
  meta?: Record<string, string>;
}

export interface NotificationProvider {
  name: string;
  send(args: {
    toEmail?: string | null;
    toWhatsApp?: string | null;
    payload: NotificationPayload;
  }): Promise<boolean>;
}

const resendProvider: NotificationProvider = {
  name: "email",
  async send({ toEmail, payload }) {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey || !toEmail) return false;
    try {
      const resend = new Resend(apiKey);
      await resend.emails.send({
        from:
          process.env.RESEND_FROM_EMAIL ??
          "Burooj Workspace <onboarding@resend.dev>",
        to: [toEmail],
        subject: `[Burooj Workspace] ${payload.title}`,
        html: `
          <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="color:#4f46e5;margin:0 0 12px;">${payload.title}</h2>
            <p style="color:#334155;line-height:1.6;">${payload.body}</p>
            <p style="margin-top:20px;">
              <a href="${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/dashboard"
                 style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">
                Open Burooj Workspace
              </a>
            </p>
          </div>
        `,
      });
      return true;
    } catch (err) {
      console.error("[Resend] Email notification failed:", err);
      return false;
    }
  },
};

const whatsappProvider: NotificationProvider = {
  name: "whatsapp",
  async send({ toWhatsApp, payload }) {
    if (process.env.WHATSAPP_ENABLED !== "true") return false;
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    if (!phoneId || !token || !toWhatsApp) return false;

    let cleanPhone = toWhatsApp.replace(/[^0-9]/g, "");
    if (cleanPhone.startsWith("00")) {
      cleanPhone = cleanPhone.slice(2);
    } else if (cleanPhone.length === 11 && cleanPhone.startsWith("03")) {
      // Auto-convert local Pakistani mobile format (03XXXXXXXXX -> 923XXXXXXXXX)
      cleanPhone = "92" + cleanPhone.slice(1);
    }
    if (!cleanPhone) return false;

    const version = process.env.WHATSAPP_API_VERSION ?? "v21.0";
    const templateMap: Record<string, string | undefined> = {
      task_assigned: process.env.WHATSAPP_TEMPLATE_TASK_ASSIGNED,
      task_reassigned: process.env.WHATSAPP_TEMPLATE_TASK_ASSIGNED,
      deadline_approaching: process.env.WHATSAPP_TEMPLATE_DEADLINE_REMINDER,
      task_overdue: process.env.WHATSAPP_TEMPLATE_TASK_OVERDUE,
    };
    const templateName = templateMap[payload.type];

    try {
      const body = templateName
        ? {
            messaging_product: "whatsapp",
            to: cleanPhone,
            type: "template",
            template: {
              name: templateName,
              language: { code: "en" },
              components: [
                {
                  type: "body",
                  parameters: [
                    { type: "text", text: payload.title.slice(0, 120) },
                    { type: "text", text: payload.body.slice(0, 240) },
                  ],
                },
              ],
            },
          }
        : {
            messaging_product: "whatsapp",
            to: cleanPhone,
            type: "text",
            text: { body: `${payload.title}\n\n${payload.body}` },
          };

      const res = await fetch(
        `https://graph.facebook.com/${version}/${phoneId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        }
      );
      return res.ok;
    } catch (err) {
      console.error("[WhatsApp] Notification failed:", err);
      return false;
    }
  },
};

export async function dispatchNotification(payload: NotificationPayload) {
  const uniqueIds = Array.from(new Set(payload.userIds.filter(Boolean)));
  if (!uniqueIds.length || !hasServiceRoleKey()) return;

  const admin = createAdminClient();
  const { data: users } = await admin
    .from("profiles")
    .select("id, email, phone, whatsapp_number, notification_preferences(*)")
    .in("id", uniqueIds)
    .eq("status", "active");

  if (!users?.length) return;

  for (const user of users as Array<{
    id: string;
    email: string;
    phone: string | null;
    whatsapp_number: string | null;
    notification_preferences?: Array<{
      in_app_enabled: boolean;
      email_enabled: boolean;
      whatsapp_enabled: boolean;
      events: Record<string, boolean>;
    }>;
  }>) {
    const prefs = user.notification_preferences?.[0];
    const eventEnabled = prefs?.events?.[payload.type] ?? true;
    if (!eventEnabled) continue;

    const channelsSent: Record<string, boolean> = {
      in_app: prefs?.in_app_enabled ?? true,
      email: false,
      whatsapp: false,
    };

    if (prefs?.email_enabled ?? true) {
      channelsSent.email = await resendProvider.send({
        toEmail: user.email,
        payload,
      });
    }

    const targetWhatsApp = user.whatsapp_number || user.phone;
    if ((prefs?.whatsapp_enabled ?? true) && targetWhatsApp) {
      channelsSent.whatsapp = await whatsappProvider.send({
        toWhatsApp: targetWhatsApp,
        payload,
      });
    }

    if (channelsSent.in_app) {
      await admin.from("notifications").insert({
        organization_id: payload.organizationId,
        user_id: user.id,
        type: payload.type,
        title: payload.title,
        body: payload.body,
        entity_type: payload.entityType ?? null,
        entity_id: payload.entityId ?? null,
        channels_sent: channelsSent,
      });
    }
  }
}

export async function sendInvitationEmail({
  toEmail,
  fullName,
  inviteUrl,
  roleName,
}: {
  toEmail: string;
  fullName?: string;
  inviteUrl: string;
  roleName: string;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: false };
  try {
    const resend = new Resend(apiKey);
    await resend.emails.send({
      from:
        process.env.RESEND_FROM_EMAIL ??
        "Burooj Workspace <onboarding@resend.dev>",
      to: [toEmail],
      subject: "You are invited to Burooj Workspace",
      html: `
        <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="color:#4f46e5;">Welcome to Burooj Workspace</h2>
          <p>Assalamu Alaikum ${fullName ?? "Team Member"},</p>
          <p>You have been invited to join <strong>Burooj Workspace</strong> as <strong>${roleName}</strong>.</p>
          <p style="margin:24px 0;">
            <a href="${inviteUrl}" style="background:#4f46e5;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">
              Accept Invitation &amp; Set Password
            </a>
          </p>
          <p style="font-size:12px;color:#64748b;">This invitation link expires in 7 days.</p>
        </div>
      `,
    });
    return { sent: true };
  } catch (err) {
    console.error("[Resend] Invite email failed:", err);
    return { sent: false };
  }
}
