import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { isDepartmentUser } from "@/lib/permissions/rbac";
import { RequestsClient } from "@/components/requests/requests-client";
import type { Department, Profile, Project } from "@/types/database";

export default async function RequestsPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const deptOnly = isDepartmentUser(profile);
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
    deptOnly
      ? Promise.resolve({ data: [] })
      : supabase.from("projects").select("*").is("archived_at", null).order("name"),
    deptOnly
      ? Promise.resolve({ data: [] })
      : supabase.from("profiles").select("*, role:roles(*)").eq("status", "active").order("full_name"),
    deptOnly
      ? Promise.resolve({ data: null })
      : supabase
          .from("request_portal_tokens")
          .select("token")
          .eq("is_active", true)
          .limit(1)
          .maybeSingle(),
  ]);

  const scopedRequests = deptOnly
    ? (requests ?? []).filter(
        (r: { requester_user_id?: string | null; department_id?: string | null }) =>
          r.requester_user_id === profile.id ||
          (profile.department_id && r.department_id === profile.department_id)
      )
    : requests ?? [];

  return (
    <RequestsClient
      currentUser={profile}
      initialRequests={scopedRequests}
      departments={(departments as Department[]) ?? []}
      projects={(projects as Project[]) ?? []}
      teamMembers={(team as Profile[]) ?? []}
      portalToken={tokenRow?.token ?? null}
    />
  );
}
