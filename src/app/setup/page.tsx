import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { Card } from "@/components/ui/primitives";
import { CheckCircle2, Database, KeyRound, ShieldCheck } from "lucide-react";

export default function SetupPage() {
  if (isSupabaseConfigured()) {
    redirect("/login");
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
      <Card className="w-full max-w-2xl p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-lg font-bold text-white">
            ب
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Burooj Workspace — Connect Supabase
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Complete these 3 quick steps to connect your permanent PostgreSQL database.
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          <div className="flex gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
            <div className="text-sm">
              <p className="font-semibold text-slate-900 dark:text-white">
                1. Add your Supabase environment variables
              </p>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                Copy <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">.env.example</code> to{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">.env.local</code> and fill in{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">SUPABASE_SERVICE_ROLE_KEY</code>.
              </p>
            </div>
          </div>

          <div className="flex gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <Database className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div className="text-sm">
              <p className="font-semibold text-slate-900 dark:text-white">
                2. Run the 3 SQL migrations in Supabase SQL Editor
              </p>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                Execute the files inside <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">supabase/migrations/</code> in order:
                <code className="ml-1">0001_initial_schema.sql</code>,{" "}
                <code>0002_rls_policies.sql</code>, and{" "}
                <code>0003_seed_defaults.sql</code>.
              </p>
            </div>
          </div>

          <div className="flex gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-violet-600" />
            <div className="text-sm">
              <p className="font-semibold text-slate-900 dark:text-white">
                3. Create your initial Owner/Admin account & restart dev server
              </p>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                Follow the 2-line Owner Bootstrap snippet in <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">README.md</code>, then restart{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">pnpm dev</code> and visit{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">/login</code>.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            Public self-registration is disabled by design. Only invited Burooj Institute members can sign in.
          </span>
        </div>
      </Card>
    </div>
  );
}
