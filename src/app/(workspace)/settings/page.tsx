import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { SettingsClient } from "@/components/settings/settings-client";

export default async function SettingsPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  const { data: prefs } = await supabase
    .from("notification_preferences")
    .select("*")
    .eq("user_id", profile.id)
    .maybeSingle();

  return (
    <SettingsClient
      profile={profile}
      prefs={prefs}
      integrations={{
        smtpConfigured: Boolean(process.env.SMTP_USER && process.env.SMTP_PASS),
        smtpUser: process.env.SMTP_USER ?? null,
        googleChatConfigured: Boolean(process.env.GOOGLE_CHAT_WEBHOOK_URL),
        resendConfigured: Boolean(process.env.RESEND_API_KEY),
        whatsappEnabled: process.env.WHATSAPP_ENABLED === "true",
      }}
    />
  );
}
