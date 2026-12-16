import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { sendEmailDirect, sendGoogleChatDirect } from "@/lib/notifications/dispatcher";

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const channel = body.channel === "google_chat" ? "google_chat" : "email";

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
        message: `Test email sent to ${toEmail}!`,
      });
    }

    const res = await sendGoogleChatDirect({
      title: "Burooj Workspace — Google Chat Connected!",
      body: `Assalamu Alaikum! Test alert triggered by ${profile.full_name}. Task assignments, Media Pipeline updates, and deadline reminders will appear here automatically.`,
      href: `${(process.env.NEXT_PUBLIC_APP_URL ?? "https://bmo-psi.vercel.app").replace(/\/$/, "")}/dashboard`,
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: res.error ?? "Google Chat test failed" },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: "Test message sent to your Google Chat Space!",
    });
  } catch (err) {
    console.error("Notification test error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
