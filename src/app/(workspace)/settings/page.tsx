import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { SettingsClient } from "@/components/settings/settings-client";
import { resolveFormConfig } from "@/lib/forms/form-config";
import type { Department, ProjectCategory, TaskStatusRecord } from "@/types/database";

export default async function SettingsPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const isOwner = profile.role?.slug === "owner_admin";
  const supabase = await createClient();
  const [
    { data: prefs },
    { data: departments },
    { data: categories },
    { data: statuses },
    { data: org },
  ] = await Promise.all([
    supabase
      .from("notification_preferences")
      .select("*")
      .eq("user_id", profile.id)
      .maybeSingle(),
    isOwner
      ? supabase.from("departments").select("*").eq("is_active", true).order("name")
      : Promise.resolve({ data: [] }),
    isOwner
      ? supabase.from("project_categories").select("*").eq("is_active", true).order("sort_order")
      : Promise.resolve({ data: [] }),
    isOwner
      ? supabase.from("task_statuses").select("*").eq("is_active", true).order("sort_order")
      : Promise.resolve({ data: [] }),
    isOwner
      ? supabase.from("organizations").select("settings").eq("id", profile.organization_id).single()
      : Promise.resolve({ data: null }),
  ]);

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
      ownerData={
        isOwner
          ? {
              departments: (departments as Department[]) ?? [],
              categories: (categories as ProjectCategory[]) ?? [],
              statuses: (statuses as TaskStatusRecord[]) ?? [],
              formConfig: resolveFormConfig(
                (org?.settings as Record<string, unknown> | null) ?? null
              ),
            }
          : null
      }
    />
  );
}
