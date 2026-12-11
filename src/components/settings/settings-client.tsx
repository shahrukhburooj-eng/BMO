"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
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
  const [designation, setDesignation] = useState(profile.designation ?? "");

  const [inApp, setInApp] = useState<boolean>(prefs?.in_app_enabled ?? true);
  const [emailEnabled, setEmailEnabled] = useState<boolean>(prefs?.email_enabled ?? true);
  const [waEnabled, setWaEnabled] = useState<boolean>(prefs?.whatsapp_enabled ?? false);
  const [saving, setSaving] = useState(false);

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

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-slate-500">
          Manage your profile, WhatsApp &amp; email notification preferences, and workspace integrations.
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
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+92 300 0000000" />
            </div>
            <div>
              <Label>WhatsApp Number (for task alerts)</Label>
              <Input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="+92 300 0000000" />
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
              <span>Email Notifications (via Resend)</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={waEnabled} onChange={(e) => setWaEnabled(e.target.checked)} />
              <span>WhatsApp Notifications (requires WhatsApp number &amp; admin integration)</span>
            </label>
          </div>

          <Button type="submit" disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Changes"}
          </Button>
        </form>
      </Card>

      {can(profile, "manage_settings") && (
        <Card className="p-6 space-y-4">
          <h2 className="text-base font-semibold">Integrations &amp; Infrastructure Status</h2>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div>
                <div className="font-medium">Resend Email Service</div>
                <div className="text-xs text-slate-500">
                  Configured via RESEND_API_KEY &amp; RESEND_FROM_EMAIL
                </div>
              </div>
              <Badge
                className={
                  integrations.resendConfigured
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-amber-50 text-amber-700"
                }
              >
                {integrations.resendConfigured ? "Connected" : "Not Configured"}
              </Badge>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div>
                <div className="font-medium">WhatsApp Cloud API (Optional)</div>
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
                {integrations.whatsappEnabled ? "Enabled" : "Disabled (Optional)"}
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
