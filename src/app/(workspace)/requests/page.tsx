import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { RequestsClient } from "@/components/requests/requests-client";
import type { Department, Profile, Project } from "@/types/database";

export default async function RequestsPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  const [
    { data: requests },
    { data: departments },
    { data: projects },
    { data: team },
    { data: tokenRow },
  ] = await Promise.all([
    supabase
      .from("department_requests")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase.from("departments").select("*").eq("is_active", true).order("name"),
    supabase.from("projects").select("*").is("archived_at", null).order("name"),
    supabase.from("profiles").select("*, role:roles(*)").eq("status", "active").order("full_name"),
    supabase
      .from("request_portal_tokens")
      .select("token")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle(),
  ]);

  return (
    <RequestsClient
      currentUser={profile}
      initialRequests={requests ?? []}
      departments={(departments as Department[]) ?? []}
      projects={(projects as Project[]) ?? []}
      teamMembers={(team as Profile[]) ?? []}
      portalToken={tokenRow?.token ?? null}
    />
  );
}
