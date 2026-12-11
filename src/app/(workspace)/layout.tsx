import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { Card } from "@/components/ui/primitives";
import { SignOutButton } from "@/components/auth/sign-out-button";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isSupabaseConfigured()) {
    redirect("/setup");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const profile = await getCurrentProfile();
  if (!profile) {
    const bootstrapSql = `INSERT INTO public.profiles (id, organization_id, role_id, full_name, email, designation, status)
SELECT
  '${user.id}',
  o.id,
  r.id,
  'Burooj Admin',
  '${user.email ?? "admin@buroojinstitute.org"}',
  'Owner / Admin',
  'active'
FROM public.organizations o
JOIN public.roles r ON r.organization_id = o.id AND r.slug = 'owner_admin'
WHERE o.slug = 'burooj-institute'
ON CONFLICT (id) DO UPDATE SET status = 'active';`;

    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <Card className="w-full max-w-2xl p-8 space-y-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Almost there — Link your Admin Profile
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              You are signed in as <strong>{user.email}</strong>, but your account does not have an active row in{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">public.profiles</code> yet.
            </p>
          </div>

          <div className="rounded-xl bg-slate-900 p-4 text-xs text-slate-100 overflow-x-auto">
            <pre>{bootstrapSql}</pre>
          </div>

          <p className="text-xs text-slate-500">
            Copy the SQL above, run it once in <strong>Supabase Dashboard → SQL Editor</strong>, then refresh this page!
          </p>

          <div className="flex items-center gap-3">
            <a
              href="/dashboard"
              className="inline-flex h-9 items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700"
            >
              I ran the SQL — Refresh Dashboard
            </a>
            <SignOutButton />
          </div>
        </Card>
      </div>
    );
  }

  const [{ count: unreadCount }, { count: pendingReqCount }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", profile.id)
      .is("read_at", null),
    supabase
      .from("department_requests")
      .select("id", { count: "exact", head: true })
      .in("status", ["submitted", "received", "reviewing"]),
  ]);

  return (
    <WorkspaceShell
      profile={profile}
      unreadNotifications={unreadCount ?? 0}
      pendingRequests={pendingReqCount ?? 0}
    >
      {children}
    </WorkspaceShell>
  );
}
