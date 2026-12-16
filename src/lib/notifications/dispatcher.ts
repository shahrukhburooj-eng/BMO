import nodemailer from "nodemailer";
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
    callmebotApiKey?: string | null;
    payload: NotificationPayload;
  }): Promise<boolean>;
}

function getAppUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "https://bmo-psi.vercel.app").replace(/\/$/, "");
}

function getTargetHref(payload: NotificationPayload) {
  const base = getAppUrl();
  if (payload.entityType === "media_video" && payload.entityId) {
    return `${base}/media?videoId=${payload.entityId}`;
  }
  if (payload.entityType === "task") {
    return `${base}/my-work`;
  }
  if (payload.entityType === "project" && payload.entityId) {
    return `${base}/projects/${payload.entityId}`;
  }
  if (payload.entityType === "department_request") {
    return `${base}/department-requests`;
  }
  return `${base}/dashboard`;
}

export function normalizeWhatsAppPhone(raw: string | null | undefined): string {
  if (!raw) return "";
  let clean = raw.replace(/[^0-9]/g, "");
  if (clean.startsWith("00")) {
    clean = clean.slice(2);
  } else if (clean.length === 11 && clean.startsWith("03")) {
    // Auto-convert local Pakistani mobile format (03XXXXXXXXX -> 923XXXXXXXXX)
    clean = "92" + clean.slice(1);
  }
  return clean;
}

function getSmtpTransporter() {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) return null;

  const host = process.env.SMTP_HOST ?? "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT ?? "465");
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

export async function sendEmailDirect({
  toEmail,
  subject,
  html,
}: {
  toEmail: string;
  subject: string;
  html: string;
}): Promise<{ ok: boolean; provider?: string; error?: string }> {
  // 1. Primary: Free Gmail / SMTP (works for ALL team emails, no domain DNS needed)
  const smtp = getSmtpTransporter();
  if (smtp) {
    try {
      const from =
        process.env.SMTP_FROM ?? `Burooj Workspace <${process.env.SMTP_USER}>`;
      await smtp.sendMail({
        from,
        to: toEmail,
        subject,
        html,
      });
      return { ok: true, provider: "gmail_smtp" };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "SMTP send failed";
      console.error("[SMTP] Email failed:", msg);
      return { ok: false, provider: "gmail_smtp", error: msg };
    }
  }

  // 2. Fallback: Resend (if configured)
  const apiKey = process.env.RESEND_API_KEY;
  if (apiKey) {
    try {
      const resend = new Resend(apiKey);
      const { error } = await resend.emails.send({
        from:
          process.env.RESEND_FROM_EMAIL ??
          "Burooj Workspace <onboarding@resend.dev>",
        to: [toEmail],
        subject,
        html,
      });
      if (error) {
        return { ok: false, provider: "resend", error: error.message };
      }
      return { ok: true, provider: "resend" };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Resend failed";
      console.error("[Resend] Email failed:", msg);
      return { ok: false, provider: "resend", error: msg };
    }
  }

  return {
    ok: false,
    error: "No email provider configured. Add SMTP_USER & SMTP_PASS in Vercel Environment Variables.",
  };
}

export async function sendWhatsAppDirect({
  toWhatsApp,
  callmebotApiKey,
  title,
  body,
  type = "task_assigned",
}: {
  toWhatsApp: string;
  callmebotApiKey?: string | null;
  title: string;
  body: string;
  type?: NotificationPayload["type"];
}): Promise<{ ok: boolean; provider?: string; error?: string }> {
  const cleanPhone = normalizeWhatsAppPhone(toWhatsApp);
  if (!cleanPhone) {
    return { ok: false, error: "Invalid phone / WhatsApp number" };
  }

  // 1. Primary: 100% Free CallMeBot WhatsApp API (per-user free API key)
  const cbKey = callmebotApiKey?.trim();
  if (cbKey) {
    try {
      const message = `*${title}*\n\n${body}\n\nOpen: ${getAppUrl()}/my-work`;
      const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
        cleanPhone
      )}&text=${encodeURIComponent(message)}&apikey=${encodeURIComponent(cbKey)}`;
      const res = await fetch(url, { method: "GET", cache: "no-store" });
      const text = await res.text();
      if (!res.ok || text.toLowerCase().includes("error")) {
        console.error("[CallMeBot] WhatsApp failed:", text);
        return { ok: false, provider: "callmebot", error: text.slice(0, 180) };
      }
      return { ok: true, provider: "callmebot" };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "CallMeBot request failed";
      console.error("[CallMeBot] WhatsApp error:", msg);
      return { ok: false, provider: "callmebot", error: msg };
    }
  }

  // 2. Fallback: Meta WhatsApp Cloud API (if enabled)
  if (process.env.WHATSAPP_ENABLED === "true") {
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    if (!phoneId || !token) {
      return { ok: false, provider: "meta", error: "Meta WhatsApp credentials incomplete" };
    }

    const version = process.env.WHATSAPP_API_VERSION ?? "v21.0";
    const templateMap: Record<string, string | undefined> = {
      task_assigned: process.env.WHATSAPP_TEMPLATE_TASK_ASSIGNED,
      task_reassigned: process.env.WHATSAPP_TEMPLATE_TASK_ASSIGNED,
      deadline_approaching: process.env.WHATSAPP_TEMPLATE_DEADLINE_REMINDER,
      task_overdue: process.env.WHATSAPP_TEMPLATE_TASK_OVERDUE,
    };
    const templateName = templateMap[type];

    try {
      const reqBody = templateName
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
                    { type: "text", text: title.slice(0, 120) },
                    { type: "text", text: body.slice(0, 240) },
                  ],
                },
              ],
            },
          }
        : {
            messaging_product: "whatsapp",
            to: cleanPhone,
            type: "text",
            text: { body: `${title}\n\n${body}` },
          };

      const res = await fetch(
        `https://graph.facebook.com/${version}/${phoneId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(reqBody),
        }
      );
      if (!res.ok) {
        const errText = await res.text();
        return { ok: false, provider: "meta", error: errText.slice(0, 180) };
      }
      return { ok: true, provider: "meta" };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Meta WhatsApp failed";
      return { ok: false, provider: "meta", error: msg };
    }
  }

  return {
    ok: false,
    error: "No CallMeBot API key saved on this profile (and Meta WhatsApp is not enabled).",
  };
}

const emailProvider: NotificationProvider = {
  name: "email",
  async send({ toEmail, payload }) {
    if (!toEmail) return false;
    const href = getTargetHref(payload);
    const result = await sendEmailDirect({
      toEmail,
      subject: `[Burooj Workspace] ${payload.title}`,
      html: `
        <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="color:#4f46e5;margin:0 0 12px;">${payload.title}</h2>
          <p style="color:#334155;line-height:1.6;white-space:pre-line;">${payload.body}</p>
          <p style="margin-top:20px;">
            <a href="${href}"
               style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">
              Open in Burooj Workspace
            </a>
          </p>
        </div>
      `,
    });
    return result.ok;
  },
};

const whatsappProvider: NotificationProvider = {
  name: "whatsapp",
  async send({ toWhatsApp, callmebotApiKey, payload }) {
    if (!toWhatsApp) return false;
    const result = await sendWhatsAppDirect({
      toWhatsApp,
      callmebotApiKey,
      title: payload.title,
      body: payload.body,
      type: payload.type,
    });
    return result.ok;
  },
};

export async function dispatchNotification(payload: NotificationPayload) {
  const uniqueIds = Array.from(new Set(payload.userIds.filter(Boolean)));
  if (!uniqueIds.length || !hasServiceRoleKey()) return;

  const admin = createAdminClient();
  const { data: users } = await admin
    .from("profiles")
    .select("id, email, phone, whatsapp_number, callmebot_apikey, notification_preferences(*)")
    .in("id", uniqueIds)
    .eq("status", "active");

  if (!users?.length) return;

  for (const user of users as Array<{
    id: string;
    email: string;
    phone: string | null;
    whatsapp_number: string | null;
    callmebot_apikey: string | null;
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
      channelsSent.email = await emailProvider.send({
        toEmail: user.email,
        payload,
      });
    }

    const targetWhatsApp = user.whatsapp_number || user.phone;
    if ((prefs?.whatsapp_enabled ?? true) && targetWhatsApp) {
      channelsSent.whatsapp = await whatsappProvider.send({
        toWhatsApp: targetWhatsApp,
        callmebotApiKey: user.callmebot_apikey,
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
  const result = await sendEmailDirect({
    toEmail,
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
  return { sent: result.ok };
}
