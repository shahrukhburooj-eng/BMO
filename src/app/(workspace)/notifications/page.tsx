import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { isManagerOrAdmin } from "@/lib/permissions/rbac";
import { NotificationsClient } from "@/components/notifications/notifications-client";

export default async function NotificationsPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  const { data: items } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(60);

  return (
    <NotificationsClient
      items={items ?? []}
      canTriggerReminders={isManagerOrAdmin(profile)}
    />
  );
}
