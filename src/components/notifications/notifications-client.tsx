"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Bell, CheckCheck, Clock } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/utils";

function broadcastUnread(unreadCount: number) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("burooj:notifications-read", { detail: { unreadCount } })
    );
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function NotificationsClient({ items: initialItems, canTriggerReminders = false }: { items: any[]; canTriggerReminders?: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  // Automatically clear unread badge when the user opens the Notifications tab
  useEffect(() => {
    const hasUnread = initialItems.some((n) => !n.read_at);
    if (!hasUnread) {
      broadcastUnread(0);
      return;
    }
    fetch("/api/notifications/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    })
      .then((r) => r.json())
      .then((d) => {
        broadcastUnread(d.unreadCount ?? 0);
        const now = new Date().toISOString();
        setItems((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: now })));
      })
      .catch(() => {});
  }, [initialItems]);

  async function handleCheckReminders() {
    setChecking(true);
    try {
      const res = await fetch("/api/reminders/check", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Failed to check reminders");
        return;
      }
      const total = (data.approachingCount ?? 0) + (data.overdueCount ?? 0);
      toast.success(
        total > 0
          ? `Sent ${data.approachingCount} upcoming & ${data.overdueCount} overdue reminder(s)`
          : "All due-date reminders are already up to date"
      );
      router.refresh();
    } finally {
      setChecking(false);
    }
  }

  async function markRead(id?: string) {
    const res = await fetch("/api/notifications/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(id ? { id } : { all: true }),
    });
    const data = await res.json().catch(() => ({}));
    const now = new Date().toISOString();
    if (id) {
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read_at: now } : n)));
    } else {
      setItems((prev) => prev.map((n) => ({ ...n, read_at: n.read_at ?? now })));
      toast.success("All notifications marked as read");
    }
    broadcastUnread(data.unreadCount ?? 0);
    router.refresh();
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function handleOpenNotification(n: any) {
    if (!n.read_at) {
      // Mark read in the background so navigation starts on the exact millisecond of click
      fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: n.id }),
        keepalive: true,
      }).catch(() => {});
      const remaining = items.filter((item) => !item.read_at && item.id !== n.id).length;
      broadcastUnread(remaining);
    }

    if (n.entity_type === "task" && n.entity_id) {
      router.push(`/tasks?taskId=${n.entity_id}`);
      return;
    }
    if (n.entity_type === "media_video" && n.entity_id) {
      router.push(`/media?videoId=${n.entity_id}`);
      return;
    }
    if (n.entity_type === "project" && n.entity_id) {
      router.push(`/projects/${n.entity_id}`);
      return;
    }
    if (n.entity_type === "department_request") {
      router.push("/requests");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          <p className="text-sm text-slate-500">
            Click any notification to open the related task, project, or department request.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canTriggerReminders && (
            <Button variant="outline" size="sm" onClick={handleCheckReminders} disabled={checking}>
              <Clock className="h-4 w-4" /> {checking ? "Checking..." : "Check Due Reminders"}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => markRead()}>
            <CheckCheck className="h-4 w-4" /> Mark All Read
          </Button>
        </div>
      </div>

      <div className="space-y-2.5">
        {items.map((n) => (
          <Card
            key={n.id}
            className={`p-4 transition-colors cursor-pointer hover:border-indigo-400 dark:hover:border-indigo-600 ${
              n.read_at
                ? "opacity-80"
                : "border-indigo-200 bg-indigo-50/30 dark:border-indigo-900 dark:bg-indigo-950/20"
            }`}
          >
            <div
              onClick={() => handleOpenNotification(n)}
              className="flex items-start justify-between gap-4"
            >
              <div className="flex gap-3">
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <span>{n.title}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-indigo-500" />
                  </div>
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
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={(e) => {
                    e.stopPropagation();
                    markRead(n.id);
                  }}
                >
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
