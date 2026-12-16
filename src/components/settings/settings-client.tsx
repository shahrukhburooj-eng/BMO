"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, MessageCircle, Save } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/database";
import { can } from "@/lib/permissions/rbac";
import { Badge, Button, Card, Input, Label } from "@/components/ui/primitives";

interface SettingsClientProps {
  profile: Profile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  prefs: any;
  integrations: {
    smtpConfigured: boolean;
    smtpUser: string | null;
    resendConfigured: boolean;
    whatsappEnabled: boolean;
  };
}

export function SettingsClient({
  profile,
  prefs,
  integrations,
}: SettingsClientProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState(profile.full_name);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [whatsapp, setWhatsapp] = useState(profile.whatsapp_number ?? "");
  const [callmebotKey, setCallmebotKey] = useState(profile.callmebot_apikey ?? "");
  const [designation, setDesignation] = useState(profile.designation ?? "");

  const [inApp, setInApp] = useState<boolean>(prefs?.in_app_enabled ?? true);
  const [emailEnabled, setEmailEnabled] = useState<boolean>(prefs?.email_enabled ?? true);
  const [waEnabled, setWaEnabled] = useState<boolean>(prefs?.whatsapp_enabled ?? true);
  const [saving, setSaving] = useState(false);
  const [testingChannel, setTestingChannel] = useState<"email" | "whatsapp" | null>(null);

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
          callmebot_apikey: callmebotKey.trim() || null,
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

  async function sendTest(channel: "email" | "whatsapp") {
    setTestingChannel(channel);
    try {
      const res = await fetch("/api/notifications/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel,
          email: profile.email,
          whatsappNumber: whatsapp.trim() || phone.trim(),
          callmebotApiKey: callmebotKey.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? `Test ${channel} failed`);
        return;
      }
      toast.success(data.message ?? `Test ${channel} sent!`);
    } finally {
      setTestingChannel(null);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-slate-500">
          Manage your profile, free Email &amp; WhatsApp alerts, and workspace integrations.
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
              <Label>WhatsApp Number (for task alerts)</Label>
              <Input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="03XXXXXXXXX or +92 300 0000000" />
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2 dark:border-emerald-900 dark:bg-emerald-950/20">
            <Label>CallMeBot Free WhatsApp API Key (Optional — 100% Free Alerts)</Label>
            <Input
              value={callmebotKey}
              onChange={(e) => setCallmebotKey(e.target.value)}
              placeholder="Paste your 6-7 digit CallMeBot API key (e.g. 1234567)"
            />
            <p className="text-xs text-slate-600 dark:text-slate-300">
              <strong>30-second setup:</strong> Save <strong>+34 644 71 98 18</strong> (CallMeBot) on your phone, send{" "}
              <code className="rounded bg-white px-1 py-0.5 text-[11px] dark:bg-slate-800">
                I allow callmebot to send me messages
              </code>{" "}
              on WhatsApp, and paste the API key it replies with above.
            </p>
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
              <span>Email Notifications (Gmail Free SMTP / Resend)</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={waEnabled} onChange={(e) => setWaEnabled(e.target.checked)} />
              <span>WhatsApp Notifications (CallMeBot Free API)</span>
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
              onClick={() => sendTest("whatsapp")}
            >
              <MessageCircle className="h-4 w-4 text-emerald-600" />
              {testingChannel === "whatsapp" ? "Sending..." : "Send Test WhatsApp"}
            </Button>
          </div>
        </form>
      </Card>

      {can(profile, "manage_settings") && (
        <Card className="p-6 space-y-4">
          <h2 className="text-base font-semibold">Integrations &amp; Infrastructure Status</h2>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div>
                <div className="font-medium">Gmail Free SMTP Email</div>
                <div className="text-xs text-slate-500">
                  {integrations.smtpConfigured
                    ? `Sending from ${integrations.smtpUser}`
                    : "Add SMTP_USER & SMTP_PASS (Google App Password) in Vercel Environment Variables"}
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
                <div className="font-medium">CallMeBot Free WhatsApp Alerts</div>
                <div className="text-xs text-slate-500">
                  100% free per-member WhatsApp alerts (set each member&apos;s API key in Settings or Team Members → Edit)
                </div>
              </div>
              <Badge className="bg-emerald-50 text-emerald-700">Ready</Badge>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div>
                <div className="font-medium">Resend Email (Optional Fallback)</div>
                <div className="text-xs text-slate-500">
                  Configured via RESEND_API_KEY &amp; RESEND_FROM_EMAIL
                </div>
              </div>
              <Badge
                className={
                  integrations.resendConfigured
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800"
                }
              >
                {integrations.resendConfigured ? "Connected" : "Optional"}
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
