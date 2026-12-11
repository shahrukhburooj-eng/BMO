"use client";

import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/utils";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function NotificationsClient({ items }: { items: any[] }) {
  const router = useRouter();

  async function markRead(id?: string) {
    const supabase = createClient();
    const now = new Date().toISOString();
    if (id) {
      await supabase.from("notifications").update({ read_at: now }).eq("id", id);
    } else {
      await supabase.from("notifications").update({ read_at: now }).is("read_at", null);
      toast.success("All notifications marked as read");
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          <p className="text-sm text-slate-500">
            Task assignments, mentions, deadline reminders, and department requests.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => markRead()}>
          <CheckCheck className="h-4 w-4" /> Mark All Read
        </Button>
      </div>

      <div className="space-y-2.5">
        {items.map((n) => (
          <Card
            key={n.id}
            className={`p-4 transition-colors ${
              n.read_at ? "opacity-75" : "border-indigo-200 bg-indigo-50/30 dark:border-indigo-900 dark:bg-indigo-950/20"
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex gap-3">
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                <div>
                  <div className="text-sm font-semibold">{n.title}</div>
                  <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                    {n.body}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                    <span>{formatDateTime(n.created_at)}</span>
                    {n.channels_sent?.email && (
                      <Badge className="bg-slate-100 text-slate-600 dark:bg-slate-800">
                        Email Sent
                      </Badge>
                    )}
                    {n.channels_sent?.whatsapp && (
                      <Badge className="bg-emerald-50 text-emerald-700 dark:bg-emerald-950">
                        WhatsApp Sent
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
              {!n.read_at && (
                <Button size="sm" variant="ghost" onClick={() => markRead(n.id)}>
                  Mark read
                </Button>
              )}
            </div>
          </Card>
        ))}
        {items.length === 0 && (
          <Card className="p-10 text-center text-sm text-slate-500">
            You are all caught up! No notifications yet.
          </Card>
        )}
      </div>
    </div>
  );
}
