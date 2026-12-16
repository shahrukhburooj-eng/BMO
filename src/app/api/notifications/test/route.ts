import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { sendEmailDirect, sendWhatsAppDirect } from "@/lib/notifications/dispatcher";

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const channel = body.channel === "whatsapp" ? "whatsapp" : "email";

    if (channel === "email") {
      const toEmail = String(body.email ?? profile.email ?? "").trim();
      if (!toEmail) {
        return NextResponse.json({ error: "No email address on profile" }, { status: 400 });
      }
      const res = await sendEmailDirect({
        toEmail,
        subject: "[Burooj Workspace] Test Email Notification",
        html: `
          <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="color:#4f46e5;margin:0 0 12px;">Email Alerts Are Working!</h2>
            <p style="color:#334155;line-height:1.6;">
              Assalamu Alaikum ${profile.full_name},<br/>
              Your Burooj Workspace email notifications are connected and working properly.
            </p>
          </div>
        `,
      });
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error ?? "Test email failed" },
          { status: 400 }
        );
      }
      return NextResponse.json({
        ok: true,
        message: `Test email sent to ${toEmail} via ${res.provider}`,
      });
    }

    const phone = String(
      body.whatsappNumber ?? profile.whatsapp_number ?? profile.phone ?? ""
    ).trim();
    const apiKey = String(body.callmebotApiKey ?? profile.callmebot_apikey ?? "").trim();

    if (!phone) {
      return NextResponse.json(
        { error: "Save your WhatsApp number first (e.g. 03XXXXXXXXX or +923XXXXXXXXX)" },
        { status: 400 }
      );
    }

    const res = await sendWhatsAppDirect({
      toWhatsApp: phone,
      callmebotApiKey: apiKey || null,
      title: "Burooj Workspace — WhatsApp Test",
      body: `Assalamu Alaikum ${profile.full_name}! Your free WhatsApp task alerts are now active.`,
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: res.error ?? "Test WhatsApp failed" },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: `Test WhatsApp sent to ${phone} via ${res.provider}`,
    });
  } catch (err) {
    console.error("Notification test error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
