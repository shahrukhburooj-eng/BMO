"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  BarChart3,
  Bell,
  CheckSquare,
  FolderKanban,
  Inbox,
  Kanban,
  LayoutDashboard,
  ListTodo,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Search,
  Settings,
  Square,
  Sun,
  Users,
  Video,
  X,
} from "lucide-react";
import type { Profile } from "@/types/database";
import { can, isDepartmentUser } from "@/lib/permissions/rbac";
import { createClient } from "@/lib/supabase/client";
import { Avatar } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import {
  formatElapsed,
  getActiveTimer,
  setActiveTimer,
  subscribeActiveTimer,
  type ActiveTimer,
} from "@/lib/timer";

interface WorkspaceShellProps {
  profile: Profile;
  unreadNotifications: number;
  pendingRequests: number;
  children: React.ReactNode;
}

export function WorkspaceShell({
  profile,
  unreadNotifications,
  pendingRequests,
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [liveUnread, setLiveUnread] = useState(unreadNotifications);
  const [livePendingReq, setLivePendingReq] = useState(pendingRequests);
  const [runningTimer, setRunningTimer] = useState<ActiveTimer | null>(null);
  const [timerSec, setTimerSec] = useState(0);
  const [stoppingTimer, setStoppingTimer] = useState(false);

  const deptOnly = isDepartmentUser(profile);

  useEffect(() => {
    setLiveUnread(unreadNotifications);
  }, [unreadNotifications]);

  useEffect(() => {
    setLivePendingReq(pendingRequests);
  }, [pendingRequests]);

  // Enforce Department User route lock — only /requests is accessible
  useEffect(() => {
    if (deptOnly && pathname !== "/requests") {
      router.replace("/requests");
    }
  }, [deptOnly, pathname, router]);

  // Listen for instant unread count updates when notifications are viewed/read
  useEffect(() => {
    const handler = (e: Event) => {
      const count = (e as CustomEvent<{ unreadCount?: number }>).detail?.unreadCount;
      if (typeof count === "number") {
        setLiveUnread(count);
      }
    };
    window.addEventListener("burooj:notifications-read", handler);
    return () => window.removeEventListener("burooj:notifications-read", handler);
  }, []);

  // Persistent live timer synced across all pages and task drawer
  useEffect(() => {
    const sync = (t: ActiveTimer | null) => {
      setRunningTimer(t);
      setTimerSec(t ? Math.max(0, Math.floor((Date.now() - t.startedAt) / 1000)) : 0);
    };
    sync(getActiveTimer());
    return subscribeActiveTimer(sync);
  }, []);

  useEffect(() => {
    if (!runningTimer) return;
    const id = setInterval(() => {
      setTimerSec(Math.max(0, Math.floor((Date.now() - runningTimer.startedAt) / 1000)));
    }, 1000);
    return () => clearInterval(id);
  }, [runningTimer]);

  async function handleStopGlobalTimer() {
    if (!runningTimer || stoppingTimer) return;
    setStoppingTimer(true);
    try {
      const mins = Math.max(1, Math.round((Date.now() - runningTimer.startedAt) / 60000));
      const res = await fetch("/api/time-entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: runningTimer.taskId,
          durationMinutes: mins,
          entryType: "timer",
          startedAt: new Date(runningTimer.startedAt).toISOString(),
          endedAt: new Date().toISOString(),
          notes: "Timer session",
        }),
      });
      if (!res.ok) {
        toast.error("Could not save timer session");
        return;
      }
      const savedNum = runningTimer.taskNumber;
      setActiveTimer(null);
      toast.success(`Saved ${mins} min to ${savedNum}`);
      router.refresh();
    } finally {
      setStoppingTimer(false);
    }
  }

  // Run a deduplicated due-date reminder check once per browser session
  useEffect(() => {
    const key = `burooj_reminders_${new Date().toISOString().slice(0, 10)}`;
    if (typeof window !== "undefined" && !sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, "1");
      fetch("/api/reminders/check", { method: "POST" }).catch(() => {});
    }
  }, []);

  // Live Supabase Realtime notifications (instant popup when assigned or reminded)
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`user-notifications-${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${profile.id}`,
        },
        (payload) => {
          const n = payload.new as {
            title?: string;
            body?: string;
            entity_type?: string;
            entity_id?: string;
          };
          setLiveUnread((c) => c + 1);
          toast.info(n.title ?? "New Notification", {
            description: n.body,
            duration: 8000,
            action:
              n.entity_type === "task" && n.entity_id
                ? {
                    label: "Open Task",
                    onClick: () => router.push(`/tasks?taskId=${n.entity_id}`),
                  }
                : n.entity_type === "department_request"
                ? {
                    label: "Open Request",
                    onClick: () => router.push("/requests"),
                  }
                : n.entity_type === "media_video" && n.entity_id
                ? {
                    label: "Open Video",
                    onClick: () => router.push(`/media?videoId=${n.entity_id}`),
                  }
                : undefined,
          });
        }
      )
      .subscribe();

    // Live badge updates on Department Requests for Managers & Owner
    let reqChannel: ReturnType<typeof supabase.channel> | null = null;
    if (can(profile, "manage_department_requests")) {
      reqChannel = supabase
        .channel(`dept-requests-${profile.organization_id}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "department_requests",
            filter: `organization_id=eq.${profile.organization_id}`,
          },
          () => {
            setLivePendingReq((c) => c + 1);
          }
        )
        .subscribe();
    }

    return () => {
      supabase.removeChannel(channel);
      if (reqChannel) supabase.removeChannel(reqChannel);
    };
  }, [profile, router]);

  const navItems = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, badge: 0 },
    { href: "/marketing", label: "Marketing", icon: Megaphone, badge: 0 },
    { href: "/media", label: "Media", icon: Video, badge: 0 },
    { href: "/projects", label: "Projects", icon: FolderKanban, badge: 0 },
    { href: "/tasks", label: "All Tasks", icon: ListTodo, badge: 0 },
    { href: "/my-work", label: "My Work", icon: CheckSquare, badge: 0 },
    { href: "/kanban", label: "Kanban Board", icon: Kanban, badge: 0 },
    {
      href: "/requests",
      label: "Department Requests",
      icon: Inbox,
      badge: can(profile, "manage_department_requests") ? livePendingReq : 0,
    },
    { href: "/team", label: "Team Members", icon: Users, badge: 0 },
    { href: "/reports", label: "Reports & Analytics", icon: BarChart3, badge: 0 },
    { href: "/notifications", label: "Notifications", icon: Bell, badge: deptOnly ? 0 : liveUnread },
    { href: "/settings", label: "Settings", icon: Settings, badge: 0 },
  ];

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  function handleGlobalSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    router.push(`/tasks?q=${encodeURIComponent(searchQuery.trim())}`);
    setMobileOpen(false);
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 dark:border-slate-800 dark:bg-slate-900 lg:static lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
          <Link href={deptOnly ? "/requests" : "/dashboard"} className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-base font-bold text-white shadow-xs">
              ب
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                Burooj Workspace
              </div>
              <div className="text-[11px] text-slate-500">
                Marketing &amp; Media
              </div>
            </div>
          </Link>
          <button
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const locked = deptOnly && item.href !== "/requests";
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);

            if (locked) {
              return (
                <div
                  key={item.href}
                  title="Restricted to internal Marketing & Media staff"
                  aria-disabled="true"
                  className="flex cursor-not-allowed select-none items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-slate-400 opacity-55 dark:text-slate-600"
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </span>
                  <Lock className="h-3.5 w-3.5 shrink-0 opacity-70" />
                </div>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                )}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.badge > 0 && (
                  <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* User Profile Footer */}
        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
            <Avatar name={profile.full_name} src={profile.avatar_url} size="md" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                {profile.full_name}
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {profile.role?.name ?? profile.designation ?? "Member"}
              </div>
            </div>
            <button
              onClick={handleSignOut}
              title="Sign out"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/90 sm:px-6">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {!deptOnly && (
              <form onSubmit={handleGlobalSearch} className="relative w-full">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search projects, tasks, BRJ-IDs, employees..."
                  className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </form>
            )}
          </div>

          <div className="flex items-center gap-2">
            {runningTimer && (
              <div className="flex items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                <button
                  type="button"
                  onClick={() => router.push(`/tasks?taskId=${runningTimer.taskId}`)}
                  className="max-w-[140px] truncate font-mono font-semibold hover:underline"
                  title={runningTimer.taskTitle}
                >
                  {runningTimer.taskNumber} · {formatElapsed(timerSec)}
                </button>
                <button
                  type="button"
                  disabled={stoppingTimer}
                  onClick={handleStopGlobalTimer}
                  className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  <Square className="h-2.5 w-2.5 fill-current" /> Stop
                </button>
              </div>
            )}

            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {!deptOnly && (
              <Link
                href="/notifications"
                className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {liveUnread > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />
                )}
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
