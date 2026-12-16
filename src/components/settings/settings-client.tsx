"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, MessageSquare, Save } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Department, Profile, ProjectCategory, TaskStatusRecord } from "@/types/database";
import type { WorkspaceFormConfig } from "@/lib/forms/form-config";
import { can } from "@/lib/permissions/rbac";
import { Badge, Button, Card, Input, Label } from "@/components/ui/primitives";
import { OwnerWorkspaceManager } from "@/components/settings/owner-workspace-manager";

interface SettingsClientProps {
  profile: Profile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  prefs: any;
  integrations: {
    smtpConfigured: boolean;
    smtpUser: string | null;
    googleChatConfigured: boolean;
    resendConfigured: boolean;
    whatsappEnabled: boolean;
  };
  ownerData?: {
    departments: Department[];
    categories: ProjectCategory[];
    statuses: TaskStatusRecord[];
    formConfig: WorkspaceFormConfig;
  } | null;
}

export function SettingsClient({
  profile,
  prefs,
  integrations,
  ownerData = null,
}: SettingsClientProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState(profile.full_name);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [whatsapp, setWhatsapp] = useState(profile.whatsapp_number ?? "");
  const [designation, setDesignation] = useState(profile.designation ?? "");

  const [inApp, setInApp] = useState<boolean>(prefs?.in_app_enabled ?? true);
  const [emailEnabled, setEmailEnabled] = useState<boolean>(prefs?.email_enabled ?? true);
  const [waEnabled, setWaEnabled] = useState<boolean>(prefs?.whatsapp_enabled ?? false);
  const [saving, setSaving] = useState(false);
  const [testingChannel, setTestingChannel] = useState<"email" | "google_chat" | null>(null);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          whatsapp_number: whatsapp.trim() || null,
          designation: designation.trim() || null,
        })
        .eq("id", profile.id);

      if (error) {
        toast.error(error.message);
        return;
      }

      await supabase.from("notification_preferences").upsert({
        user_id: profile.id,
        in_app_enabled: inApp,
        email_enabled: emailEnabled,
        whatsapp_enabled: waEnabled,
      });

      toast.success("Profile & notification preferences saved");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function sendTest(channel: "email" | "google_chat") {
    setTestingChannel(channel);
    try {
      const res = await fetch("/api/notifications/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel,
          email: profile.email,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Test failed");
        return;
      }
      toast.success(data.message ?? "Test alert sent!");
    } finally {
      setTestingChannel(null);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-slate-500">
          Manage your profile, Email &amp; Google Chat alerts, and workspace integrations.
        </p>
      </div>

      <Card className="p-6">
        <h2 className="text-base font-semibold">My Profile &amp; Notification Preferences</h2>
        <form onSubmit={saveProfile} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Full Name</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
            <div>
              <Label>Designation</Label>
              <Input value={designation} onChange={(e) => setDesignation(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Phone Number</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03XXXXXXXXX or +92 300 0000000" />
            </div>
            <div>
              <Label>WhatsApp Number</Label>
              <Input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="03XXXXXXXXX or +92 300 0000000" />
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="text-xs font-semibold uppercase text-slate-500">
              Notification Channels
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={inApp} onChange={(e) => setInApp(e.target.checked)} />
              <span>In-App Notifications</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={emailEnabled} onChange={(e) => setEmailEnabled(e.target.checked)} />
              <span>Email Notifications (Brevo / SMTP)</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={waEnabled} onChange={(e) => setWaEnabled(e.target.checked)} />
              <span>Official Meta WhatsApp Cloud API (Optional — future)</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save Changes"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={testingChannel !== null}
              onClick={() => sendTest("email")}
            >
              <Mail className="h-4 w-4" />
              {testingChannel === "email" ? "Sending..." : "Send Test Email"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={testingChannel !== null}
              onClick={() => sendTest("google_chat")}
            >
              <MessageSquare className="h-4 w-4 text-emerald-600" />
              {testingChannel === "google_chat" ? "Sending..." : "Send Test Google Chat"}
            </Button>
          </div>
        </form>
      </Card>

      {ownerData && profile.role?.slug === "owner_admin" && (
        <OwnerWorkspaceManager
          initialDepartments={ownerData.departments}
          initialCategories={ownerData.categories}
          initialStatuses={ownerData.statuses}
          initialFormConfig={ownerData.formConfig}
        />
      )}

      {can(profile, "manage_settings") && (
        <Card className="p-6 space-y-4">
          <h2 className="text-base font-semibold">Integrations &amp; Infrastructure Status</h2>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div>
                <div className="font-medium">SMTP Email Service (Brevo / Gmail)</div>
                <div className="text-xs text-slate-500">
                  {integrations.smtpConfigured
                    ? `Sending via ${integrations.smtpUser}`
                    : "Add SMTP_HOST, SMTP_PORT, SMTP_USER & SMTP_PASS in Vercel Environment Variables"}
                </div>
              </div>
              <Badge
                className={
                  integrations.smtpConfigured
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-amber-50 text-amber-700"
                }
              >
                {integrations.smtpConfigured ? "Connected" : "Setup Needed"}
              </Badge>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div>
                <div className="font-medium">Google Chat Alerts (Official Webhook)</div>
                <div className="text-xs text-slate-500">
                  {integrations.googleChatConfigured
                    ? "Connected to your Google Chat Space (free & official)"
                    : "Add GOOGLE_CHAT_WEBHOOK_URL in Vercel Environment Variables"}
                </div>
              </div>
              <Badge
                className={
                  integrations.googleChatConfigured
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-amber-50 text-amber-700"
                }
              >
                {integrations.googleChatConfigured ? "Connected" : "Setup Needed"}
              </Badge>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div>
                <div className="font-medium">Official Meta WhatsApp Cloud API (Optional)</div>
                <div className="text-xs text-slate-500">
                  Configured via WHATSAPP_ENABLED, WHATSAPP_PHONE_NUMBER_ID &amp; WHATSAPP_ACCESS_TOKEN
                </div>
              </div>
              <Badge
                className={
                  integrations.whatsappEnabled
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800"
                }
              >
                {integrations.whatsappEnabled ? "Enabled" : "Optional"}
              </Badge>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div>
                <div className="font-medium">Supabase Private Storage</div>
                <div className="text-xs text-slate-500">
                  Bucket: workspace-files (Signed URLs only, no public exposure)
                </div>
              </div>
              <Badge className="bg-emerald-50 text-emerald-700">Active</Badge>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
