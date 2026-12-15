"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
} from "lucide-react";
import type { Profile, Project, TaskStatusRecord } from "@/types/database";
import { can } from "@/lib/permissions/rbac";
import { Avatar, Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
import { CreateTaskModal } from "@/components/tasks/create-task-modal";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { PRIORITY_STYLES, formatDate, isOverdue } from "@/lib/utils";

interface TasksClientProps {
  currentUser: Profile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  initialTasks: any[];
  projects: Project[];
  statuses: TaskStatusRecord[];
  teamMembers: Profile[];
  initialSearch?: string;
  initialTaskId?: string | null;
}

export function TasksClient({
  currentUser,
  initialTasks,
  projects,
  statuses,
  teamMembers,
  initialSearch = "",
  initialTaskId = null,
}: TasksClientProps) {
  const router = useRouter();
  const [search, setSearch] = useState(initialSearch);
  const [projectFilter, setProjectFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"due_date" | "created_at" | "priority">("due_date");
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(initialTaskId);

  const priorityRank: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

  const filtered = initialTasks
    .filter((t) => {
      if (projectFilter !== "all" && t.project_id !== projectFilter) return false;
      if (statusFilter !== "all" && t.status_id !== statusFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (
        assigneeFilter !== "all" &&
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        !(t.assignees ?? []).some((a: any) => a.user_id === assigneeFilter)
      ) {
        return false;
      }
      if (search.trim()) {
        const hay = `${t.task_number} ${t.title} ${t.project?.name ?? ""} ${
          t.category ?? ""
        } ${(t.assignees ?? [])
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((a: any) => a.profile?.full_name ?? "")
          .join(" ")}`.toLowerCase();
        if (!hay.includes(search.toLowerCase())) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === "priority") {
        return (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9);
      }
      if (sortBy === "created_at") {
        return (b.created_at ?? "").localeCompare(a.created_at ?? "");
      }
      return (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31");
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">All Tasks</h1>
          <p className="text-sm text-slate-500">
            Track deliverables, deadlines, multi-person assignments, and hours across projects.
          </p>
        </div>
        {can(currentUser, "create_task") && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New Task
          </Button>
        )}
      </div>

      {/* Filter Toolbar */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              placeholder="Search task ID, title, project, assignee..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
            <option value="all">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
            <option value="all">All Assignees</option>
            {teamMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.full_name}
              </option>
            ))}
          </Select>
          <Select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "due_date" | "created_at" | "priority")}
          >
            <option value="due_date">Sort: Due Date</option>
            <option value="priority">Sort: Priority</option>
            <option value="created_at">Sort: Newest</option>
          </Select>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <Select
            className="w-40"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </Select>
          <span className="text-xs text-slate-500">
            Showing <strong>{filtered.length}</strong> of {initialTasks.length} tasks
          </span>
        </div>
      </Card>

      {/* Tasks Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Task &amp; Project</th>
                <th className="px-4 py-3">Assignees</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Due Date</th>
                <th className="px-4 py-3">Hours</th>
                <th className="px-4 py-3">Activity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((t) => {
                const overdue = isOverdue(t.due_date, t.status?.is_terminal);
                return (
                  <tr
                    key={t.id}
                    onClick={() => setSelectedTaskId(t.id)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {t.task_number}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {t.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {t.project?.name ?? "Standalone"}{" "}
                        {t.category ? `· ${t.category}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex -space-x-1.5">
                        {(t.assignees ?? []).map(
                          // eslint-disable-next-line @typescript-eslint/no-explicit-any
                          (a: any) => (
                            <Avatar
                              key={a.id}
                              name={a.profile?.full_name}
                              src={a.profile?.avatar_url}
                              size="xs"
                            />
                          )
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        style={{
                          backgroundColor: `${t.status?.color ?? "#64748b"}20`,
                          color: t.status?.color ?? "#64748b",
                        }}
                      >
                        {t.status?.name}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge className={PRIORITY_STYLES[t.priority]?.className}>
                        {PRIORITY_STYLES[t.priority]?.label}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span
                        className={
                          overdue
                            ? "inline-flex items-center gap-1 font-semibold text-rose-600"
                            : "text-slate-600 dark:text-slate-400"
                        }
                      >
                        {overdue && <AlertCircle className="h-3.5 w-3.5" />}
                        {formatDate(t.due_date)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {t.actual_hours}h / {t.estimated_hours}h
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="h-3.5 w-3.5" />
                          {t.comments?.length ?? 0}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Paperclip className="h-3.5 w-3.5" />
                          {t.attachments?.length ?? 0}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    No tasks match your current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <CreateTaskModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => router.refresh()}
        projects={projects}
        statuses={statuses}
        teamMembers={teamMembers}
      />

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
