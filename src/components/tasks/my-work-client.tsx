"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar as CalendarIcon, Kanban, List } from "lucide-react";
import type { Profile, Project, TaskStatusRecord } from "@/types/database";
import { Badge, Card } from "@/components/ui/primitives";
import { KanbanBoard } from "@/components/kanban/kanban-board";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { PRIORITY_STYLES, formatDate, isOverdue } from "@/lib/utils";

interface MyWorkClientProps {
  currentUser: Profile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  myTasks: any[];
  projects: Project[];
  statuses: TaskStatusRecord[];
  teamMembers: Profile[];
}

export function MyWorkClient({
  currentUser,
  myTasks,
  projects,
  statuses,
  teamMembers,
}: MyWorkClientProps) {
  const router = useRouter();
  const [view, setView] = useState<"list" | "kanban" | "calendar">("list");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const overdue = myTasks.filter((t) => isOverdue(t.due_date, t.status?.is_terminal));
  const dueToday = myTasks.filter((t) => t.due_date === today && !t.status?.is_terminal);
  const inProgress = myTasks.filter((t) => t.status?.slug === "in_progress");
  const underReview = myTasks.filter((t) => t.status?.slug === "under_review");
  const upcoming = myTasks.filter(
    (t) => t.due_date && t.due_date > today && !t.status?.is_terminal
  );
  const completed = myTasks.filter((t) => t.status?.is_terminal);

  const sections = [
    { title: "Overdue", items: overdue, accent: "text-rose-600" },
    { title: "Due Today", items: dueToday, accent: "text-amber-600" },
    { title: "In Progress", items: inProgress, accent: "text-blue-600" },
    { title: "Under Review", items: underReview, accent: "text-violet-600" },
    { title: "Upcoming", items: upcoming, accent: "text-slate-700 dark:text-slate-200" },
    { title: "Completed", items: completed, accent: "text-emerald-600" },
  ];

  // Group tasks by due_date for calendar agenda view
  const byDate = myTasks.reduce<Record<string, typeof myTasks>>((acc, t) => {
    const key = t.due_date ?? "No Deadline";
    if (!acc[key]) acc[key] = [];
    acc[key].push(t);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Work</h1>
          <p className="text-sm text-slate-500">
            Your personal assigned tasks, deadlines, time logs, and review queue.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              ["list", "List", List],
              ["kanban", "Kanban", Kanban],
              ["calendar", "Calendar", CalendarIcon],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setView(key)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                view === key
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {/* Quick KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500">Total Assigned</div>
          <div className="mt-1 text-2xl font-bold">{myTasks.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Due Today</div>
          <div className="mt-1 text-2xl font-bold text-amber-600">{dueToday.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Overdue</div>
          <div className="mt-1 text-2xl font-bold text-rose-600">{overdue.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Completed</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">{completed.length}</div>
        </Card>
      </div>

      {view === "list" && (
        <div className="space-y-5">
          {sections.map((section) => (
            <Card key={section.title} className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 dark:border-slate-800">
                <h2 className={`text-sm font-semibold ${section.accent}`}>
                  {section.title} ({section.items.length})
                </h2>
              </div>
              {section.items.length === 0 ? (
                <div className="px-5 py-4 text-xs text-slate-400">
                  No tasks in {section.title.toLowerCase()}.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {section.items.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => setSelectedTaskId(t.id)}
                      className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-slate-400">
                            {t.task_number}
                          </span>
                          <span className="text-sm font-medium">{t.title}</span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {t.project?.name ?? "Standalone"} · Est. {t.estimated_hours}h · Logged{" "}
                          {t.actual_hours}h
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge className={PRIORITY_STYLES[t.priority]?.className}>
                          {PRIORITY_STYLES[t.priority]?.label}
                        </Badge>
                        <Badge
                          style={{
                            backgroundColor: `${t.status?.color ?? "#64748b"}20`,
                            color: t.status?.color ?? "#64748b",
                          }}
                        >
                          {t.status?.name}
                        </Badge>
                        <span className="text-xs text-slate-500">{formatDate(t.due_date)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {view === "kanban" && (
        <KanbanBoard
          currentUser={currentUser}
          initialTasks={myTasks}
          projects={projects}
          statuses={statuses}
          teamMembers={teamMembers}
          defaultViewMode="my"
          hideHeader
        />
      )}

      {view === "calendar" && (
        <div className="space-y-4">
          {Object.keys(byDate)
            .sort()
            .map((dateKey) => (
              <Card key={dateKey} className="p-4">
                <h3 className="text-sm font-semibold text-indigo-600">
                  {dateKey === "No Deadline" ? dateKey : formatDate(dateKey)}
                </h3>
                <div className="mt-2 space-y-2">
                  {byDate[dateKey].map((t) => (
                    <div
                      key={t.id}
                      onClick={() => setSelectedTaskId(t.id)}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                    >
                      <span className="font-medium">
                        {t.task_number} — {t.title}
                      </span>
                      <Badge
                        style={{
                          backgroundColor: `${t.status?.color ?? "#64748b"}20`,
                          color: t.status?.color ?? "#64748b",
                        }}
                      >
                        {t.status?.name}
                      </Badge>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
        </div>
      )}

      {selectedTaskId && (
        <TaskDetailDrawer
          key={selectedTaskId}
          taskId={selectedTaskId}
          onClose={() => setSelectedTaskId(null)}
          onUpdated={() => router.refresh()}
          currentUser={currentUser}
          statuses={statuses}
          teamMembers={teamMembers}
          projects={projects}
        />
      )}
    </div>
  );
}
